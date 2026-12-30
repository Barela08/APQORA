# APQORA Standalone Android Build Worker

This container compiles real, signed Android APKs using OpenJDK 17, Gradle 8.7, and Android SDK Build-Tools 34.0.0.

## Deploy (Cloud Run / Railway / Fly.io / VPS)

```bash
docker build -t apqora-android-worker ./worker
docker run -d -p 8080:8080 \
  -e APQORA_BUILD_WORKER_SECRET="your-strong-random-secret" \
  -e APQORA_KEYSTORE_PATH="/secrets/release.jks" \
  -e APQORA_KEYSTORE_PASSWORD="your-store-password" \
  -e APQORA_KEY_ALIAS="apqora" \
  -e APQORA_KEY_PASSWORD="your-key-password" \
  -v /secure/path/release.jks:/secrets/release.jks:ro \
  apqora-android-worker
```

## Connect to APQORA Backend

Set these environment variables on your APQORA server:

```env
APQORA_BUILD_WORKER_URL=https://your-worker-url.example.com
APQORA_BUILD_WORKER_SECRET=your-strong-random-secret
```

Never commit keystores or worker secrets to Git.
