import { getReleaseArchive } from "./archive-data";
import { ArchiveIndex, archiveIndexMetadata } from "./archive-index";

export const dynamic = "error";
export const metadata = archiveIndexMetadata;

export default async function ArchivePage() {
  return ArchiveIndex(await getReleaseArchive());
}
