import { randomUUID } from "node:crypto";
import {
  mkdir,
  readFile,
  writeFile,
  copyFile,
  chmod,
  unlink,
} from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import {
  BadRequestException,
  NotFoundException,
  HttpException,
} from "@nestjs/common";
import { rekognition } from "./rekognition";
import { pool, one, rows, tx } from "./db";
import { uploadDir, queueMediaDeletion } from "./media";
import { z } from "zod";
import { uuid } from "./validation";

const hourlySelfieLimit = z.coerce
  .number()
  .int()
  .min(1)
  .max(100)
  .parse(process.env.RATE_SELFIE_PER_HOUR || 5);
export const faceComparisonEnabled = () =>
  process.env.ENABLE_FACE_COMPARE === "true" && !!process.env.AWS_REGION;
export async function comparePhotos(
  selfie: Uint8Array,
  photos: Uint8Array[],
  invoke: typeof rekognition = rekognition,
) {
  if (!faceComparisonEnabled()) return null;

  for (const bytes of [selfie, ...photos]) {
    const found = await invoke("DetectFaces", {
      Image: { Bytes: Buffer.from(bytes).toString("base64") },
      Attributes: ["DEFAULT"],
    });
    if (found.FaceDetails?.length !== 1 || found.FaceDetails[0].Confidence < 99)
      return {
        passed: false,
        reason:
          "Use a clear photo with one visible face. You can request a human review.",
      };
  }
  for (const bytes of photos) {
    const result = await invoke("CompareFaces", {
      SourceImage: { Bytes: Buffer.from(selfie).toString("base64") },
      TargetImage: { Bytes: Buffer.from(bytes).toString("base64") },
      SimilarityThreshold: 98,
      QualityFilter: "AUTO",
    });
    if (!result.FaceMatches?.some((m: any) => (m.Similarity ?? 0) >= 98))
      return {
        passed: false,
        reason:
          "These photos could not be confidently matched. You can request a human review.",
      };
  }
  return { passed: true, reason: "Photo comparison passed." };
}
export async function submitSelfie(
  actor: string,
  file: Express.Multer.File,
  raw: any,
) {
  const input = z
    .object({ consent: z.literal("true"), postId: uuid.optional() })
    .parse(raw);
  if (!file?.buffer?.length || file.buffer.length > 8 * 1024 * 1024)
    throw new BadRequestException("Choose a clear selfie up to 8 MB.");
  const id = randomUUID(),
    dir = join(uploadDir, "verification");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  const selfie = join(dir, id + "-selfie.jpg");
  const refs: string[] = [];
  let committed = false;
  try {
    const content = await sharp(file.buffer, { limitInputPixels: 20000000 })
      .rotate()
      .resize({
        width: 1200,
        height: 1200,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 88 })
      .toBuffer();
    const meta = await sharp(content).metadata();
    if ((meta.width ?? 0) < 200 || (meta.height ?? 0) < 200)
      throw new BadRequestException("Use a larger, clear selfie.");
    await writeFile(selfie, content, { mode: 0o600 });
    const record = await tx(async (db) => {
      const existing = await one(
        db,
        "SELECT 1 FROM selfie_reviews WHERE owner=$1 AND state='pending' AND retention_until>now() AND (post_id=$2::uuid OR ($2::uuid IS NULL AND post_id IS NULL))",
        [actor, input.postId || null],
      );
      if (existing)
        throw new BadRequestException(
          "A review is already pending. Withdraw it before trying again.",
        );
      const quota = await one(
        db,
        "SELECT count(*)::int AS n FROM selfie_reviews WHERE owner=$1 AND created_at>now()-interval '1 hour'",
        [actor],
      );
      if (quota.n >= hourlySelfieLimit)
        throw new BadRequestException(
          "Please wait before submitting another selfie.",
        );
      const targets = input.postId
        ? await rows(
            db,
            "SELECT m.* FROM post_media pm JOIN media m ON m.id=pm.media_id JOIN posts p ON p.id=pm.post_id WHERE p.id=$1 AND p.author=$2 ORDER BY pm.position",
            [input.postId, actor],
          )
        : await rows(
            db,
            "SELECT m.* FROM users u JOIN media m ON m.id=u.avatar_id WHERE u.id=$1",
            [actor],
          );
      if (!targets.length || targets.some((m) => m.kind !== "image"))
        throw new BadRequestException(
          "Choose a Moment with photos, or add your profile photo first.",
        );
      for (let i = 0; i < targets.length; i++) {
        const path = join(dir, id + "-reference-" + i + ".jpg");
        await copyFile(targets[i].path, path);
        await chmod(path, 0o600);
        refs.push(path);
      }
      await db.query(
        "UPDATE selfie_reviews SET state='withdrawn',reason='Superseded by a new verification.' WHERE owner=$1 AND state='approved' AND (post_id=$2::uuid OR ($2::uuid IS NULL AND post_id IS NULL))",
        [actor, input.postId || null],
      );
      await db.query(
        "INSERT INTO selfie_reviews(id,owner,post_id,profile_media_id,media_ids,selfie_path,reference_paths) VALUES($1,$2,$3,$4,$5,$6,$7)",
        [
          id,
          actor,
          input.postId || null,
          input.postId ? null : targets[0].id,
          targets.map((m) => m.id),
          selfie,
          refs,
        ],
      );
      await db.query(
        "INSERT INTO audit(id,action,target) VALUES($1,'selfie_submitted',$2)",
        [randomUUID(), actor],
      );
      return { id, media_ids: targets.map((m) => m.id) };
    });
    committed = true;
    let result: Awaited<ReturnType<typeof comparePhotos>> = null;
    try {
      result = await comparePhotos(
        content,
        await Promise.all(refs.map((p) => readFile(p))),
      );
    } catch {
      /* Provider failure stays pending, never approved. */
    }
    if (result)
      await tx(async (db) => {
        await db.query(
          "UPDATE selfie_reviews SET state=$2,reason=$3,reviewed_at=now(),method='aws-rekognition' WHERE id=$1 AND state='pending'",
          [id, result.passed ? "approved" : "rejected", result.reason],
        );
        await db.query("INSERT INTO audit(id,action,target) VALUES($1,$2,$3)", [
          randomUUID(),
          result.passed ? "photo_compare_passed" : "photo_compare_failed",
          actor,
        ]);
      });
    return {
      id,
      state: result ? (result.passed ? "approved" : "rejected") : "pending",
      message:
        result?.reason ||
        "Submitted for review. No verification badge is shown while pending.",
    };
  } catch (e) {
    if (!committed)
      await Promise.all(
        [selfie, ...refs].map((p) => unlink(p).catch(() => {})),
      );
    if (!committed && !(e instanceof HttpException))
      throw new BadRequestException(
        "This selfie could not be read. Take a clear photo and try again.",
      );
    throw e;
  }
}
export async function selfieStatus(actor: string) {
  return rows(
    pool,
    "SELECT id,post_id,state,reason,method,created_at,retention_until FROM selfie_reviews WHERE owner=$1 ORDER BY created_at DESC LIMIT 30",
    [actor],
  );
}
export async function withdrawSelfie(actor: string, id: string) {
  return tx(async (db) => {
    const r = await one(
      db,
      "SELECT * FROM selfie_reviews WHERE id=$1 AND owner=$2",
      [id, actor],
    );
    if (!r) throw new NotFoundException();
    await queueMediaDeletion(
      db,
      [r.selfie_path, ...r.reference_paths].filter(Boolean),
    );
    await db.query(
      "UPDATE selfie_reviews SET state='withdrawn',selfie_path=NULL,reference_paths='{}' WHERE id=$1",
      [id],
    );
    return { ok: true };
  });
}
export async function expireSelfies() {
  await tx(async (db) => {
    const expired = await rows(
      db,
      "SELECT * FROM selfie_reviews WHERE retention_until<=now() AND selfie_path IS NOT NULL",
    );
    for (const r of expired) {
      await queueMediaDeletion(db, [r.selfie_path, ...r.reference_paths]);
      await db.query(
        "UPDATE selfie_reviews SET state=CASE WHEN state='pending' THEN 'rejected' ELSE state END, reason=CASE WHEN state='pending' THEN 'Review expired. Please submit a new selfie.' ELSE reason END,selfie_path=NULL,reference_paths='{}' WHERE id=$1",
        [r.id],
      );
    }
  });
}

export async function requestHumanReview(actor: string, id: string) {
  return tx(async (db) => {
    const row = await one(
      db,
      "UPDATE selfie_reviews SET state='pending',method='manual',reason='Human review requested.' WHERE id=$1 AND owner=$2 AND state='rejected' AND retention_until>now() AND selfie_path IS NOT NULL RETURNING id",
      [id, actor],
    );
    if (!row)
      throw new BadRequestException(
        "A human review is unavailable. Please submit a new selfie.",
      );
    await db.query(
      "INSERT INTO audit(id,action,target) VALUES($1,'selfie_human_review_requested',$2)",
      [randomUUID(), id],
    );
    return { ok: true };
  });
}
