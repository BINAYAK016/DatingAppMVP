import {
  RekognitionClient,
  DetectFacesCommand,
  CompareFacesCommand,
} from "@aws-sdk/client-rekognition";

// AWS's default credential chain supports environment credentials and EC2 IAM roles.
// No keys, images or comparison payloads are logged.
export async function rekognition(
  operation: "DetectFaces" | "CompareFaces",
  data: any,
): Promise<any> {
  const client = new RekognitionClient({
    region: process.env.AWS_REGION,
    maxAttempts: 1,
  });
  const image = (i: any) => ({ Bytes: Buffer.from(i.Bytes, "base64") });
  try {
    const command =
      operation === "DetectFaces"
        ? new DetectFacesCommand({ ...data, Image: image(data.Image) })
        : new CompareFacesCommand({
            ...data,
            SourceImage: image(data.SourceImage),
            TargetImage: image(data.TargetImage),
          });
    return await client.send(command as DetectFacesCommand, {
      abortSignal: AbortSignal.timeout(12000),
    });
  } finally {
    client.destroy();
  }
}
