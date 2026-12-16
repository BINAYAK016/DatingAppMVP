# Admin, verification and private Moments

Implemented on 16 December 2026. The user authorized AWS Rekognition photo comparison with consent.

## Local review

Customer preview runs at http://127.0.0.1:8083. The isolated operator dashboard is at http://127.0.0.1:4510/admin. Use the synthetic operator key from `tests/compose.ui.yaml` locally. A deployed instance uses its private `ADMIN_KEY`.

Selfie uploads share the existing media upload admission limits. Replies into chat share the message quota.

The dashboard includes account and activity totals, a seven-day Moments chart, account search and suspension, photo reviews, reports, audit history and API/job metrics. Demo accounts are counted separately. Message metrics expose counts only.

Operator API calls require `X-Admin-Key`. Keys stay in tab memory. Locking clears the key and dashboard. Evidence loads through authenticated requests and temporary object URLs. Evidence access and decisions are audited. Suspension revokes account sessions. This implements one operator key, without individual staff accounts or roles.

Public Nginx admin routes should remain blocked. Use an SSH tunnel for remote operator access.

```powershell
ssh -i "YOUR_KEY.pem" -L 4511:127.0.0.1:4100 ubuntu@YOUR_SERVER_IP
```

Open http://127.0.0.1:4511/admin with the tunnel running, then enter the server's operator key.

## Selfie verification

Profile offers **Verify my profile photo**. An uploaded main photo is required. An owned photo Moment's menu offers **Verify these photos**.

The capture surface opens the front camera and has no gallery import or editor. After capture, the consent sheet says the selfie is only for safety and verification and will not appear in profiles, Moments or chat. No selfie upload happens before **Agree & verify**.

Consent covers AWS comparison and authorized human review. Automated comparison requires exactly one detected face in the selfie and each reference, plus a similarity of at least 98 for every reference photo. Similarity is a comparison threshold, not an identity probability.

The **Real photo** badge applies only to an approved Moment's exact attached image set. Pending, rejected and withdrawn reviews do not confer a badge. Starting a new review supersedes a prior approval for the same target. Profile approval applies to the reviewed main photo.

Provider errors leave the review pending. Rejected comparisons offer **Request human review**. Human approval requires confirmation that all reference photos were checked and a reason. Unverified Moments remain visible to their authorized audience.

This is photo comparison with a capture-only client. It does not establish legal identity, age or liveness. A malicious client can bypass a client-side camera restriction. A production liveness service would require a separate integration.

Evidence files live separately from the normal media table and customer media routes, with restrictive filesystem permissions. Evidence access expires after seven days. Maintenance queues expired files for deletion. Withdrawal immediately revokes evidence access and the badge and queues deletion. Account and Moment deletion also queue evidence cleanup.

The seven-day rule concerns active app storage. Pre-existing backups require a corresponding retention policy. It does not establish AWS's independent processing or retention behavior.

### AWS configuration

Comparison defaults to disabled. Add the following to the backend's private runtime settings.

```dotenv
ENABLE_FACE_COMPARE=true
AWS_REGION=ap-southeast-2
```

Use an IAM role with these operations. The SDK supports its default credential chain, including an EC2 role and environment credentials. Keep credentials out of the mobile app and Git.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["rekognition:DetectFaces", "rekognition:CompareFaces"],
      "Resource": "*"
    }
  ]
}
```

Images are sent as bytes. This flow does not need an S3 bucket. An EC2 container must be able to reach its role's IMDSv2 endpoint. Adjust the metadata hop limit for the container network if required.

Provider tests use synthetic responses. A live AWS comparison needs an enabled region, credentials and an opted-in test submission before it can be described as operational on a server.

## Moments and privacy

Moments support the existing ordered photo attachments, caption and a new optional prompt answer. Server checks govern feeds, details, saves, chat references and media delivery.

Only the poster receives like counts. Other viewers get their own liked state and no count. Comments default to private between poster and commenter. The poster can share an individual comment with current matches or restore privacy. Blocks, suspension and the commenter's current match with the poster still restrict access.

**Reply in chat** creates or continues a matched conversation. The server protects retries against duplicate messages.

### Nearby

Nearby starts off. Users may grant location permission, then must choose and confirm a broad area from the supported cities. Sangai stores no coordinates, addresses or distances. The browser discards any location result locally. Native permission does not start background tracking.

A nearby Moment appears only to authorized matches. Confirmation also enables broad-area presence for chat suggestions. Both expire after two hours. Moment options can turn off that Moment's area. Profile's Nearby control turns off all nearby Moments and chat presence.

When both current matches have independently confirmed the same unexpired area, chat suggests meeting in a public place. This means a shared broad area, without a measured distance. The chat prompt can be dismissed.

The deployed site's Permissions-Policy must permit same-origin geolocation for the optional web permission.

```nginx
add_header Permissions-Policy "camera=(self), microphone=(self), geolocation=(self)" always;
```

Validate and reload Nginx after changing the Sangai site configuration.

### Weekly recaps

Maintenance creates a recap for the previous completed UTC week, Monday through Sunday. It selects up to five of the user's own Moments, newest first. The job runs at API startup and checks once a minute. A unique owner/week key prevents duplicates.

Recaps start private. Owners can share with current matches, restore privacy or delete. Deleting a recap preserves original Moments and prevents regeneration for that week. Deleting a Moment removes it from recaps. Shared reads recheck matching, blocks, suspension and post visibility.

Cards appear on Moments and Profile when a recap exists. Authorized matches can see shared recaps on a profile.

## Integration

Migrations `015_safety_moments.sql`, `016_verification_indexes.sql` and `017_private_comment_threads.sql` add the new tables, fields, indexes and private-thread participants. Existing migration checksums are unchanged.

`compose.yaml` passes optional AWS settings to the API. The isolated test stack uses local Mailpit, disabled push and persistent fixture database/media volumes. Its upload, post and selfie limits are raised for repeated automated journeys. Regular selfie submissions default to five per hour. API builds accept an optional `NPM_REGISTRY` argument, defaulting to npm's canonical registry.

Mobile adds Expo SDK 57-compatible `expo-location` and foreground permission text. A fresh native binary is required for the native location flow. Bundle exports alone do not verify physical camera, permission or keyboard behavior.
