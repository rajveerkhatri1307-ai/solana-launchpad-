import { NextResponse } from "next/server";

export async function POST(req) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const name = formData.get("name");
    const symbol = formData.get("symbol");
    const description = formData.get("description");

    if (!file) return NextResponse.json({ error: "No image uploaded" }, { status: 400 });

    const imgData = new FormData();
    imgData.append("file", file);

    const imgRes = await fetch("https://" + "api.pinata.cloud/pinning/pinFileToIPFS", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.PINATA_JWT}` },
      body: imgData,
    });
    const imgJson = await imgRes.json();
    if (!imgRes.ok) throw new Error(imgJson.error?.details || "Image upload failed");

    const imageUri = "https://" + "gateway.pinata.cloud/ipfs/" + imgJson.IpfsHash;

    const metaRes = await fetch("https://" + "api.pinata.cloud/pinning/pinJSONToIPFS", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.PINATA_JWT}`,
      },
      body: JSON.stringify({ name, symbol, description, image: imageUri }),
    });
    const metaJson = await metaRes.json();
    if (!metaRes.ok) throw new Error(metaJson.error?.details || "Metadata upload failed");

    return NextResponse.json({
      uri: "https://" + "gateway.pinata.cloud/ipfs/" + metaJson.IpfsHash,
      image: imageUri,
    });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Upload failed" }, { status: 500 });
  }
}
