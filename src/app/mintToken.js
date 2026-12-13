import { Keypair, PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  MINT_SIZE,
  getMinimumBalanceForRentExemptMint,
  createInitializeMintInstruction,
  getAssociatedTokenAddress,
  createAssociatedTokenAccountInstruction,
  createMintToInstruction,
  createSetAuthorityInstruction,
  AuthorityType,
} from "@solana/spl-token";
import { getTreasuryPubkey } from "./treasury";

const METAPLEX_PROGRAM_ID = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
const PINATA_JWT = process.env.NEXT_PUBLIC_PINATA_JWT || "";

async function uploadToIpfs(imageFile, metaPayload) {
  if (!PINATA_JWT) {
    return { uri: "https://pump.royal", imageUrl: "" };
  }

  const fd = new FormData();
  fd.append("file", imageFile);
  const imgRes = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", {
    method: "POST",
    headers: { Authorization: `Bearer ${PINATA_JWT}` },
    body: fd,
  });
  const imgJson = await imgRes.json();
  const imageUrl = imgJson.IpfsHash ? `https://gateway.pinata.cloud/ipfs/${imgJson.IpfsHash}` : "";

  const jsonRes = await fetch("https://api.pinata.cloud/pinning/pinJSONToIPFS", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${PINATA_JWT}`,
    },
    body: JSON.stringify({ ...metaPayload, image: imageUrl }),
  });
  const jsonOut = await jsonRes.json();
  const uri = jsonOut.IpfsHash ? `https://gateway.pinata.cloud/ipfs/${jsonOut.IpfsHash}` : "https://pump.royal";
  return { uri, imageUrl };
}

function buildMetadataIx(mintPk, payerPk, name, symbol, uri) {
  const [metadataPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("metadata"), METAPLEX_PROGRAM_ID.toBuffer(), mintPk.toBuffer()],
    METAPLEX_PROGRAM_ID
  );

  const enc = new TextEncoder();
  const strBytes = (s, max) => {
    const b = enc.encode(s.slice(0, max));
    const out = new Uint8Array(4 + b.length);
    new DataView(out.buffer).setUint32(0, b.length, true);
    out.set(b, 4);
    return out;
  };

  const parts = [
    new Uint8Array([33]),
    strBytes(name, 32),
    strBytes(symbol, 10),
    strBytes(uri, 200),
    new Uint8Array([0, 0, 0, 0, 0, 0]),
    new Uint8Array([1, 0]),
  ];

  const totalLen = parts.reduce((acc, a) => acc + a.length, 0);
  const data = new Uint8Array(totalLen);
  let offset = 0;
  parts.forEach((p) => {
    data.set(p, offset);
    offset += p.length;
  });

  return {
    programId: METAPLEX_PROGRAM_ID,
    keys: [
      { pubkey: metadataPda, isSigner: false, isWritable: true },
      { pubkey: mintPk, isSigner: false, isWritable: false },
      { pubkey: payerPk, isSigner: true, isWritable: false },
      { pubkey: payerPk, isSigner: true, isWritable: true },
      { pubkey: payerPk, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(data),
  };
}

export async function launchSolanaToken({
  connection,
  wallet,
  name,
  symbol,
  description,
  twitter,
  website,
  telegram,
  imageFile,
  claimKing = false,
  onStatus,
}) {
  if (onStatus) onStatus("Uploading logo & socials to IPFS...");
  const { uri, imageUrl } = await uploadToIpfs(imageFile, {
    name,
    symbol,
    description: description || `${name} ($${symbol}) minted on pump.royal`,
    extensions: {
      ...(twitter ? { twitter } : {}),
      ...(website ? { website } : {}),
      ...(telegram ? { telegram } : {}),
    },
  });

  const totalFeeSol = claimKing ? 0.26 : 0.01;
  if (onStatus) onStatus(`Approve ${totalFeeSol} SOL launch in wallet...`);

  const mintKeypair = Keypair.generate();
  const mintPk = mintKeypair.publicKey;
  const payerPk = wallet.publicKey;
  const feeDest = getTreasuryPubkey();
  const rent = await getMinimumBalanceForRentExemptMint(connection);
  const ata = await getAssociatedTokenAddress(mintPk, payerPk);

  const tx = new Transaction();
  tx.add(
    SystemProgram.transfer({
      fromPubkey: payerPk,
      toPubkey: feeDest,
      lamports: Math.round(totalFeeSol * LAMPORTS_PER_SOL),
    })
  );
  tx.add(SystemProgram.createAccount({ fromPubkey: payerPk, newAccountPubkey: mintPk, space: MINT_SIZE, lamports: rent, programId: TOKEN_PROGRAM_ID }));
  tx.add(createInitializeMintInstruction(mintPk, 6, payerPk, payerPk, TOKEN_PROGRAM_ID));
  tx.add(buildMetadataIx(mintPk, payerPk, name, symbol, uri));
  tx.add(createAssociatedTokenAccountInstruction(payerPk, ata, payerPk, mintPk));
  tx.add(createMintToInstruction(mintPk, ata, payerPk, BigInt("1000000000000000")));
  tx.add(createSetAuthorityInstruction(mintPk, payerPk, AuthorityType.MintTokens, null));
  tx.add(createSetAuthorityInstruction(mintPk, payerPk, AuthorityType.FreezeAccount, null));

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.feePayer = payerPk;
  tx.partialSign(mintKeypair);

  const signature = await wallet.sendTransaction(tx, connection);
  if (onStatus) onStatus("Confirming on Solana Mainnet...");
  await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");

  return { mintAddress: mintPk.toString(), signature, imageUrl };
}
