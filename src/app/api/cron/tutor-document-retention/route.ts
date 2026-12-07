import { NextResponse } from "next/server";
import { env } from "@/shared/lib/env";
import { processTutorDocumentRetention } from "@/server/services/tutor-document-retention.service";

export async function GET(request: Request) {
  const cronSecret = env.CRON_SECRET;
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const deletedDocuments = await processTutorDocumentRetention();
    return NextResponse.json({ ok: true, deletedDocuments });
  } catch (error) {
    console.error("Tutor document retention job failed", error);
    return NextResponse.json(
      { error: "Tutor document retention could not be completed." },
      { status: 500 },
    );
  }
}
