import { NextResponse } from "next/server";

// Digital Asset Links for the Android app (a Trusted Web Activity of this site), served at
// /.well-known/assetlinks.json (rewrite in next.config.mjs). It proves the app and the site belong together,
// so the app opens the site full screen without a browser bar. Fingerprints: the upload key the app was built
// with, plus Google Play's app-signing key (Play Console → Setup → App signing) in env ANDROID_CERT_SHA256
// (comma-separated). Package name: env ANDROID_APP_PACKAGE.
export const dynamic = "force-dynamic";

const UPLOAD_KEY_SHA256 = (process.env.ANDROID_UPLOAD_SHA256 || "").trim();

export async function GET() {
  const pkg = (process.env.ANDROID_APP_PACKAGE || "in.createcrypto.app").trim();
  const prints = [UPLOAD_KEY_SHA256, ...String(process.env.ANDROID_CERT_SHA256 || "").split(",")]
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  const body = prints.length
    ? [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: pkg, sha256_cert_fingerprints: [...new Set(prints)] } }]
    : [];
  return NextResponse.json(body, { headers: { "Cache-Control": "public, max-age=300" } });
}
