import {verifyPortalPodAccessRelease} from './portal-pod-access-release-manifest.mjs';
import {verifyDriverUntrackedStartRelease} from './driver-untracked-start-release-manifest.mjs';
import {verifyLoadRelease} from './load-release-manifest.mjs';
import {verifyDriverNoteProofsRelease} from './driver-note-proofs-release-manifest.mjs';
import { verifyLoadNoteDateRelease } from './load-note-date-release-manifest.mjs';
import { verifyOperatorPodReaderRelease } from './operator-pod-reader-release-manifest.mjs';
import { verifyDriverActualDateRelease } from './driver-actual-date-release-manifest.mjs';
import { verifyPortalShipmentsPerformanceRelease } from './portal-shipments-performance-release-manifest.mjs';
import { verifyPlannedFiscalDetachRelease } from './planned-fiscal-detach-release-manifest.mjs';
import { verifyCteRemanagementRelease } from './cte-remanagement-release-manifest.mjs';
import { verifyFinanceOperationsRelease } from './finance-operations-release-manifest.mjs';
import { verifyFlexibleDeliveryRelease } from './flexible-delivery-release-manifest.mjs';
import { verifyPortalOperationalRelease } from './portal-operational-release-manifest.mjs';
import { verifyPortalCnpjRelease } from './portal-cnpj-release-manifest.mjs';
import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { verifyBaselineFollowups } from "./baseline-followup-manifest.mjs";
import { verifyBaselineSupplements } from "./baseline-supplement-manifest.mjs";
import { verifyContractorCteRelease } from './contractor-cte-release-manifest.mjs';
import { verifyCteSubcontractingRelease } from './cte-subcontracting-release-manifest.mjs';
import { verifyCteBillingPayerRelease } from './cte-billing-payer-release-manifest.mjs';
import { verifyReceiptOcrRelease } from './receipt-ocr-release-manifest.mjs';
import { verifyOperationsReadRelease } from './operations-read-release-manifest.mjs';
import { verifyOpenaiReceiptRelease } from './openai-receipt-release-manifest.mjs';
import { verifyLoadOperationalFieldsRelease } from './load-operational-fields-release-manifest.mjs';
import { verifyDriverReadinessRelease } from './driver-readiness-release-manifest.mjs';
import { verifyQuickCargoRelease } from './quick-cargo-release-manifest.mjs';
import { verifyDrawnSignatureRelease } from './drawn-signature-release-manifest.mjs';
import { verifyLoadNoteCheckRelease } from './load-note-check-release-manifest.mjs';
import { verifyOperationalLoadArchiveRelease } from './operational-load-archive-release-manifest.mjs';

import { verifyDriverAgentChatRelease } from './driver-agent-chat-release-manifest.mjs';
import { verifyInvoiceProductsRelease } from './invoice-products-release-manifest.mjs';
import { verifyDriverArrivalUnmappedRelease } from './driver-arrival-unmapped-release-manifest.mjs';

const REPOSITORY_ROOT = fileURLToPath(new URL("..", import.meta.url));
const MANIFEST_PATH = "docs/qa/baseline-candidate-manifest.json";
const MIGRATIONS_PATH = "supabase/migrations";

// Historical observation, not proof that production is still at this version.
// Reconfirm the live ledger before capturing or applying any database schema.
export const LIVE_OBSERVATION = Object.freeze({
  projectRef: "qcvnsdrbcchaxvawcngk",
  observedDateUtc: "2026-09-26",
  migrationCount: 896,
  maxVersion: "20260924155758",
});

export const EXPECTED_FORWARD_FILES = Object.freeze([
  "20260926183928_restore_portal_list_contracts.sql",
  "20260926184015_restrict_incident_personnel_reads.sql",
  "20260926185847_enforce_fiscal_document_load_tenant.sql",
  "20260926185848_restore_fiscal_freight_rpcs.sql",
  "20260926190513_restore_address_candidate_recording_rpc.sql",
  "20260926190732_restore_inventory_public_rpcs.sql",
  "20260926190733_restore_team_access_public_rpcs.sql",
  "20260926191248_restore_portal_occurrence_command_rpcs.sql",
  "20260926191257_restore_ssx_mapping_conflict_review_rpcs.sql",
  "20260926191456_restore_client_mdfe_documents_v1.sql",
  "20260926191500_restore_delete_load_item_v4.sql",
  "20260926191625_restore_operator_route_reader.sql",
  "20260926191630_restore_productivity_report_reader.sql",
]);

function assertExpectedObservation(observation) {
  if (observation.migrationCount !== 896 || observation.maxVersion !== "20260924155758") {
    throw new Error("Historical production ledger checkpoint changed; reconfirm the live source before preparing a new baseline");
  }
}

function assertExactForwardFiles(actualFiles) {
  const expected = EXPECTED_FORWARD_FILES;
  const missing = expected.filter((file) => !actualFiles.includes(file));
  if (missing.length) {
    throw new Error(`Expected exactly 13 candidate forwards after ${LIVE_OBSERVATION.maxVersion}; `
      + `missing: ${missing.join(", ")}`);
  }
}

export async function inspectBaselineCandidate(root = REPOSITORY_ROOT) {
  assertExpectedObservation(LIVE_OBSERVATION);
  const packageJson = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
  const supabaseCliVersion = packageJson.devDependencies?.supabase;
  if (!/^\d+\.\d+\.\d+$/.test(supabaseCliVersion ?? "")) {
    throw new Error("Supabase CLI must be pinned to an exact version in package.json");
  }

  const migrationDirectory = resolve(root, MIGRATIONS_PATH);
  const directoryEntries = await readdir(migrationDirectory, { withFileTypes: true });
  const forwardFiles = directoryEntries
    .filter((entry) => entry.name.endsWith(".sql") && /^\d{14}/.test(entry.name))
    .map((entry) => entry.name)
    .filter((name) => name.slice(0, 14) > LIVE_OBSERVATION.maxVersion)
    .sort();
  assertExactForwardFiles(forwardFiles);
  if (directoryEntries.some((entry) => forwardFiles.includes(entry.name) && !entry.isFile())) {
    throw new Error("Candidate forward migration must be a regular file");
  }

  const forwards = await Promise.all(EXPECTED_FORWARD_FILES.map(async (filename) => {
    const sql = await readFile(resolve(migrationDirectory, filename));
    if (sql.includes("\r\n")) {
      throw new Error(`${filename} must use LF line endings before hashing the release artifact`);
    }
    return {
      version: filename.slice(0, 14),
      filename,
      sha256: createHash("sha256").update(sql).digest("hex"),
    };
  }));
  const candidate = {
    formatVersion: 1,
    purpose: "CI-only baseline candidate; no production schema or SQL content",
    liveObservation: LIVE_OBSERVATION,
    requiresFreshLiveLedgerCheck: true,
    supabaseCliVersion,
    forwards,
  };
  const supplements = await verifyBaselineSupplements({ root, forwardFiles, entries: directoryEntries });
  const releaseAddition = await verifyContractorCteRelease({ root, forwardFiles, entries: directoryEntries });
  const subcontractingAddition = await verifyCteSubcontractingRelease({ root, forwardFiles, entries: directoryEntries });
  const payerAddition = await verifyCteBillingPayerRelease({ root, forwardFiles, entries: directoryEntries });
  const receiptOcrAddition = await verifyReceiptOcrRelease({ root, forwardFiles, entries: directoryEntries });
  const operationsReadAddition = await verifyOperationsReadRelease({ root, forwardFiles, entries: directoryEntries });
  const openaiReceiptAddition = await verifyOpenaiReceiptRelease({ root, forwardFiles, entries: directoryEntries });
  const loadFieldsAddition = await verifyLoadOperationalFieldsRelease({ root, forwardFiles, entries: directoryEntries });
  const driverReadinessAddition = await verifyDriverReadinessRelease({ root, forwardFiles, entries: directoryEntries });
  const quickCargoAddition = await verifyQuickCargoRelease({ root, forwardFiles, entries: directoryEntries });
  const drawnSignatureAddition = await verifyDrawnSignatureRelease({ root, forwardFiles, entries: directoryEntries });
  const loadNoteCheckAddition = await verifyLoadNoteCheckRelease({ root, forwardFiles, entries: directoryEntries });
  const archiveAddition = await verifyOperationalLoadArchiveRelease({ root, forwardFiles, entries: directoryEntries });
  const arrivalAddition = await verifyDriverArrivalUnmappedRelease({ root, forwardFiles, entries: directoryEntries });
  const invoiceProductsAddition = await verifyInvoiceProductsRelease({ root, forwardFiles, entries: directoryEntries });
  const fiscalDetachAddition = await verifyPlannedFiscalDetachRelease({ root, forwardFiles, entries: directoryEntries });
  const cteRemanagementAddition = await verifyCteRemanagementRelease({ root, forwardFiles, entries: directoryEntries });
  const financeOperationsAddition = await verifyFinanceOperationsRelease({ root, forwardFiles, entries: directoryEntries });
  const flexibleDeliveryAddition = await verifyFlexibleDeliveryRelease({ root, forwardFiles, entries: directoryEntries });
  const loadReleaseAddition = await verifyLoadRelease({root,forwardFiles,entries:directoryEntries});
  const loadNoteDateAddition = await verifyLoadNoteDateRelease({ root, forwardFiles, entries: directoryEntries });
  const operatorPodReaderAddition = await verifyOperatorPodReaderRelease({ root, forwardFiles, entries: directoryEntries });
  const driverActualDateAddition = await verifyDriverActualDateRelease({ root, forwardFiles, entries: directoryEntries });
  const portalShipmentsPerformanceAddition = await verifyPortalShipmentsPerformanceRelease({ root, forwardFiles, entries: directoryEntries });
  const portalOperationalAddition = await verifyPortalOperationalRelease({ root, forwardFiles, entries: directoryEntries });
  const portalCnpjAddition = await verifyPortalCnpjRelease({ root, forwardFiles, entries: directoryEntries });
  const agentChatAddition = await verifyDriverAgentChatRelease({ root, forwardFiles, entries: directoryEntries });
  const portalPodAccessAddition = await verifyPortalPodAccessRelease({ root, forwardFiles, entries: directoryEntries });
  const untrackedStartAddition = await verifyDriverUntrackedStartRelease({ root, forwardFiles, entries: directoryEntries });
  const noteProofAddition = await verifyDriverNoteProofsRelease({ root, forwardFiles, entries: directoryEntries });
  const multiTripManifest = JSON.parse(await readFile(resolve(root, 'docs/qa/driver-multiple-trips-release-manifest.json'), 'utf8'));
  const multiTripFile = '20261209152619_allow_multiple_running_trips_per_driver.sql';
  if (multiTripManifest.formatVersion !== 1 || multiTripManifest.purpose !== 'agvlog-driver-multiple-trips' || multiTripManifest.filename !== multiTripFile || !forwardFiles.includes(multiTripFile) || !directoryEntries.find(entry => entry.name === multiTripFile)?.isFile() || createHash('sha256').update(await readFile(resolve(migrationDirectory, multiTripFile))).digest('hex') !== multiTripManifest.sha256) throw new Error('Driver multiple trips migration manifest mismatch');
  const previousRomaneioFile = '20261208161410_load_romaneio_invoice_snapshot.sql';
  if (multiTripManifest.previous?.filename !== previousRomaneioFile || !forwardFiles.includes(previousRomaneioFile) || createHash('sha256').update(await readFile(resolve(migrationDirectory, previousRomaneioFile))).digest('hex') !== multiTripManifest.previous.sha256) throw new Error('Romaneio migration manifest mismatch');
  const supplementFiles = new Set(supplements?.forwards.map(({ filename }) => filename) ?? []);
  const followups = await verifyBaselineFollowups({ root, candidate,
    forwardFiles: forwardFiles.filter((filename) => filename !== multiTripFile && filename !== previousRomaneioFile && !portalPodAccessAddition?.filenames.includes(filename) && !untrackedStartAddition?.filenames.includes(filename) && !noteProofAddition?.filenames.includes(filename) && !supplementFiles.has(filename) && filename !== releaseAddition?.filename && filename !== subcontractingAddition?.filename && filename !== payerAddition?.filename && filename !== receiptOcrAddition?.filename && filename !== operationsReadAddition?.filename && filename !== openaiReceiptAddition?.filename && filename !== loadFieldsAddition?.filename && filename !== driverReadinessAddition?.filename && filename !== quickCargoAddition?.filename && filename !== drawnSignatureAddition?.filename && filename !== loadNoteCheckAddition?.filename && filename !== archiveAddition?.filename && filename !== arrivalAddition?.filename && filename !== invoiceProductsAddition?.filename && filename !== agentChatAddition?.filename && filename !== portalCnpjAddition?.filename && filename !== fiscalDetachAddition?.filename && filename !== cteRemanagementAddition?.filename && filename !== financeOperationsAddition?.filename && filename !== flexibleDeliveryAddition?.filename && filename !== portalOperationalAddition?.filename && filename !== portalShipmentsPerformanceAddition?.filename && filename !== driverActualDateAddition?.filename && filename !== operatorPodReaderAddition?.filename && filename !== loadNoteDateAddition?.filename && filename !== loadReleaseAddition?.filename), entries: directoryEntries });
  return { candidate, followups, supplements, releaseAddition, subcontractingAddition, payerAddition, receiptOcrAddition, operationsReadAddition, openaiReceiptAddition,loadFieldsAddition,driverReadinessAddition,quickCargoAddition,drawnSignatureAddition };
}

export async function buildBaselineCandidateManifest(root = REPOSITORY_ROOT) {
  return (await inspectBaselineCandidate(root)).candidate;
}

export async function verifyBaselineCandidateManifest(root = REPOSITORY_ROOT) {
  const generated = `${JSON.stringify(await buildBaselineCandidateManifest(root), null, 2)}\n`;
  const saved = await readFile(resolve(root, MANIFEST_PATH), "utf8");
  if (saved.replace(/\r\n/g, "\n") !== generated) {
    throw new Error("Baseline candidate manifest differs from repository migrations or the pinned checkpoint; preserve the reviewed original and investigate the divergence");
  }
  return JSON.parse(saved);
}

export async function runBaselineCandidateCommand(root = REPOSITORY_ROOT, args = []) {
  if (args.length > 1 || (args.length === 1 && args[0] !== "--write")) {
    throw new Error("Usage: node scripts/check-baseline-candidate.mjs [--write]");
  }
  const { candidate, followups, supplements } = await inspectBaselineCandidate(root);
  const generated = `${JSON.stringify(candidate, null, 2)}\n`;
  let saved;
  try { saved = await readFile(resolve(root, MANIFEST_PATH), "utf8"); }
  catch (error) { if (error.code !== "ENOENT" || args[0] !== "--write") throw error; }
  if (saved !== undefined && saved.replace(/\r\n/g, "\n") !== generated) {
    throw new Error("Baseline candidate manifest differs from repository migrations or the pinned checkpoint; --write cannot replace a reviewed original");
  }
  if (saved === undefined) await writeFile(resolve(root, MANIFEST_PATH), generated, { flag: "wx" });
  return `Baseline candidate manifest passed: ${candidate.forwards.length} original forwards + ${followups?.forwards.length ?? 0} reviewed follow-ups + ${supplements?.forwards.length ?? 0} reviewed supplements; historical live ledger ${candidate.liveObservation.migrationCount}/${candidate.liveObservation.maxVersion}. Fresh live confirmation and separate application review still required.`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runBaselineCandidateCommand(REPOSITORY_ROOT, process.argv.slice(2)).then(console.log).catch((error) => {
    console.error(`Baseline candidate check failed: ${error.message}`);
    process.exitCode = 1;
  });
}
