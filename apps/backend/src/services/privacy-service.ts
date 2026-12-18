import { AppError, type DataExport, type EraseAccountResponse } from '@idcp/shared';
import { randomUUID } from 'node:crypto';
import { nowIso } from '../db/database';
import type { Logger } from '../logger';
import type { Storage } from '../storage';
import type { AuditRepository } from '../repositories/system-repo';
import type { ErasureFilesRepository } from '../repositories/erasure-files-repo';
import type { UsersRepository } from '../repositories/auth-repo';
import type { PrivacyRepository } from '../repositories/privacy-repo';
import type { PasswordHasher } from '../auth/password';
import type { AuthenticatedActor } from './auth-service';
import { processErasureFiles } from './erasure-files';

/**
 * Data-subject rights (privacy policy §7, Uganda DPPA s.24–25, GDPR art. 15/17).
 *
 * Two operations, both about one person rather than one organisation:
 *   - `exportData()` returns everything the platform holds about the caller, as JSON.
 *   - `eraseAccount()` anonymises the account, kills its credentials and removes its drafts,
 *     while keeping organisation records the business is entitled (and obliged) to retain.
 *
 * Neither reaches into another organisation: every query is scoped to the caller's user id, and
 * the documents returned are only those the caller uploaded.
 */
export interface PrivacyTransactionRepositories {
  privacy: Pick<
    PrivacyRepository,
    | 'lockDraftsForUser'
    | 'documentPageKeys'
    | 'enqueueFileDeletion'
    | 'revokeSessions'
    | 'revokeDevices'
    | 'deletePasswordResets'
    | 'revokeApiKeys'
    | 'expirePairings'
    | 'anonymiseInvitations'
    | 'deleteDraft'
    | 'anonymiseUser'
    | 'renameOrganisation'
  >;
  audit: Pick<AuditRepository, 'record'>;
}

export interface PrivacyServiceRepositories {
  users: Pick<UsersRepository, 'findById'>;
  privacy: Pick<
    PrivacyRepository,
    | 'organisationsForUser'
    | 'documentsForUser'
    | 'reviewsForUser'
    | 'auditForUser'
    | 'organisationsOwnedBy'
    | 'ownersForOrganisation'
    | 'pagesForDocument'
    | 'extractionsForUser'
    | 'extractionFieldsForUser'
    | 'reviewChangesForUser'
    | 'sessionsForUser'
    | 'devicesForUser'
    | 'apiKeysForUser'
  >;
  erasureFiles: Pick<
    ErasureFilesRepository,
    'listPending' | 'withLockedPending' | 'recordFailedAttempt' | 'countForUser'
  >;
  transaction<T>(run: (repositories: PrivacyTransactionRepositories) => Promise<T>): Promise<T>;
}

export class PrivacyService {
  private readonly users: PrivacyServiceRepositories['users'];
  private readonly privacy: PrivacyServiceRepositories['privacy'];
  private readonly erasureFiles: PrivacyServiceRepositories['erasureFiles'];
  private readonly transaction: PrivacyServiceRepositories['transaction'];

  constructor(
    repositories: PrivacyServiceRepositories,
    private readonly storage: Storage,
    private readonly hasher: PasswordHasher,
    private readonly logger: Logger,
  ) {
    this.users = repositories.users;
    this.privacy = repositories.privacy;
    this.erasureFiles = repositories.erasureFiles;
    this.transaction = repositories.transaction;
  }

  async exportData(actor: AuthenticatedActor): Promise<DataExport> {
    const user = await this.users.findById(actor.userId);
    if (!user) throw new AppError('NOT_FOUND', 'Account not found.');

    const organisations = await this.privacy.organisationsForUser(actor.userId);
    const documents = await this.privacy.documentsForUser(actor.userId);
    const [
      pagesByDocument,
      extractionRows,
      extractionFields,
      reviews,
      reviewChanges,
      sessions,
      devices,
      apiKeys,
      auditEntries,
    ] = await Promise.all([
      Promise.all(
        documents.map(
          async (document) =>
            [document.id, await this.privacy.pagesForDocument(document.id)] as const,
        ),
      ),
      this.privacy.extractionsForUser(actor.userId),
      this.privacy.extractionFieldsForUser(actor.userId),
      this.privacy.reviewsForUser(actor.userId),
      this.privacy.reviewChangesForUser(actor.userId),
      this.privacy.sessionsForUser(actor.userId),
      this.privacy.devicesForUser(actor.userId),
      this.privacy.apiKeysForUser(actor.userId),
      this.privacy.auditForUser(actor.userId),
    ]);
    const pages = new Map(pagesByDocument);
    const fields = new Map<string, typeof extractionFields>();
    for (const field of extractionFields) {
      const list = fields.get(field.extraction_id) ?? [];
      list.push(field);
      fields.set(field.extraction_id, list);
    }

    return {
      generatedAt: nowIso(),
      formatVersion: 1,
      account: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        locale: user.locale,
        createdAt: user.created_at,
        lastLoginAt: user.last_login_at,
        mfaEnabledAt: user.mfa_enabled_at,
      },
      sessions: sessions.map((row) => ({
        id: row.id,
        userAgent: row.user_agent,
        expiresAt: row.expires_at,
        revokedAt: row.revoked_at,
        createdAt: row.created_at,
      })),
      devices: devices.map((row) => ({
        id: row.id,
        organisationId: row.organisation_id,
        name: row.name,
        platform: row.platform,
        appVersion: row.app_version,
        lastSeenAt: row.last_seen_at,
        revokedAt: row.revoked_at,
        createdAt: row.created_at,
      })),
      apiKeys: apiKeys.map((row) => ({
        id: row.id,
        organisationId: row.organisation_id,
        name: row.name,
        prefix: row.key_prefix,
        scopes: JSON.parse(row.scopes) as string[],
        lastUsedAt: row.last_used_at,
        revokedAt: row.revoked_at,
        expiresAt: row.expires_at,
        createdAt: row.created_at,
      })),
      organisations: organisations.map((row) => ({
        id: row.id,
        name: row.name,
        role: row.role,
        joinedAt: row.created_at,
      })),
      documents: documents.map((row) => ({
        id: row.id,
        documentType: row.document_type,
        mimeType: row.mime_type,
        status: row.status,
        createdAt: row.created_at,
        fileUrl: `/api/v1/documents/${row.id}/file`,
        pages: (pages.get(row.id) ?? []).map((page) => ({
          pageNumber: page.page_number,
          width: page.width,
          height: page.height,
          ocrText: page.ocr_text,
          ocrWords: JSON.parse(page.ocr_words) as unknown,
          fileUrl: `/api/v1/documents/${row.id}/pages/${page.page_number}/file`,
        })),
      })),
      extractions: extractionRows.map((row) => ({
        id: row.id,
        documentId: row.document_id,
        attempt: row.attempt,
        provider: row.provider,
        modelVersion: row.model_version,
        confidence: row.confidence,
        needsReview: row.needs_review === 1,
        udm: JSON.parse(row.udm) as unknown,
        createdAt: row.created_at,
        fields: (fields.get(row.id) ?? []).map((field) => ({
          path: field.field_path,
          label: field.field_label,
          value: field.value_text,
          normalisedValue: field.value_normalised,
          confidence: field.confidence,
          pageNumber: field.page_number,
          needsReview: field.needs_review === 1,
        })),
      })),
      reviews: reviews.map((row) => ({
        id: row.id,
        documentId: row.document_id,
        status: row.status,
        approvedUdm: row.approved_udm === null ? null : (JSON.parse(row.approved_udm) as unknown),
        notes: row.notes,
        completedAt: row.completed_at,
        createdAt: row.created_at,
      })),
      reviewChanges: reviewChanges.map((row) => ({
        reviewId: row.review_id,
        fieldPath: row.field_path,
        originalValue: row.original_value,
        correctedValue: row.corrected_value,
        originalConfidence: row.original_confidence,
        changedBy: row.changed_by,
        createdAt: row.created_at,
      })),
      auditEntries: auditEntries.map((row) => ({
        action: row.action,
        targetType: row.target_type,
        createdAt: row.created_at,
      })),
      notes: [
        'This file is generated on request and is not stored on the server.',
        'Document originals and page images are available from the fileUrl links using this account’s authenticated API session; links are relative to the API origin and are not public URLs.',
        'All extraction attempts, structured values, normalised values, OCR text and OCR word data for documents uploaded by this account are included.',
        'Audit entries are capped at the 1,000 most recent actions by this account.',
      ],
    };
  }

  /**
   * Anonymise the caller. Refuses while they are one of several owners, because the organisation
   * would be left without an accountable person; a sole owner may erase, and the organisation is
   * anonymised with them.
   */
  async eraseAccount(
    actor: AuthenticatedActor,
    input: { password: string },
  ): Promise<EraseAccountResponse> {
    const user = await this.users.findById(actor.userId);
    if (!user) throw new AppError('NOT_FOUND', 'Account not found.');
    if (!user.password_hash) {
      throw new AppError(
        'CONFLICT',
        'This account has no password set, so the request cannot be confirmed here. Ask an administrator to erase it.',
      );
    }
    if (!(await this.hasher.verify(user.password_hash, input.password))) {
      throw new AppError('INVALID_CREDENTIALS', 'That password is not correct.');
    }

    const owned = await this.privacy.organisationsOwnedBy(actor.userId);
    for (const { organisation_id: organisationId } of owned) {
      const owners = await this.privacy.ownersForOrganisation(organisationId);
      if (owners.length > 1) {
        throw new AppError(
          'CONFLICT',
          'You are one of several owners. Make another person the owner first, then erase your account.',
        );
      }
    }

    const anonymisedAt = nowIso();
    const draftsRemoved = await this.transaction(async (repositories) => {
      // Lock selected rows on PostgreSQL so they cannot become approved while erasure is deleting
      // them. SQLite serialises the write transaction with BEGIN IMMEDIATE.
      const records = repositories.privacy;
      const drafts = await records.lockDraftsForUser(actor.userId);
      const fileKeys = new Set(drafts.map((row) => row.storage_key));
      for (const draft of drafts) {
        const pages = await records.documentPageKeys(draft.id);
        for (const page of pages) fileKeys.add(page.storage_key);
      }
      for (const key of fileKeys) {
        await records.enqueueFileDeletion(randomUUID(), actor.userId, key, anonymisedAt);
      }
      await records.revokeSessions(actor.userId, nowIso());
      await records.revokeDevices(actor.userId, nowIso(), nowIso());
      await records.deletePasswordResets(actor.userId);
      await records.revokeApiKeys(actor.userId, anonymisedAt);
      await records.expirePairings(actor.userId);
      await records.anonymiseInvitations(
        actor.userId,
        `deleted-${actor.userId}@erased.invalid`,
        anonymisedAt,
      );
      for (const draft of drafts) {
        await records.deleteDraft(draft.id, actor.userId);
      }
      await records.anonymiseUser(
        actor.userId,
        `deleted-${actor.userId}@erased.invalid`,
        'Erased account',
        nowIso(),
        nowIso(),
      );
      // A sole owner leaves an organisation with no accountable person: rename it rather than
      // delete records the business may be required to keep.
      for (const { organisation_id: organisationId } of owned) {
        await records.renameOrganisation(organisationId, 'Erased organisation', nowIso());
      }
      await repositories.audit.record({
        organisationId: actor.organisationId,
        actorType: 'system',
        actorId: actor.userId,
        action: 'privacy.account_erased',
        targetType: 'user',
        targetId: actor.userId,
        metadata: { draftingDocumentsRemoved: drafts.length },
      });
      return drafts.length;
    });

    // The durable queue was committed alongside the account change. An interrupted process or
    // failed delete leaves its row for the maintenance scheduler, not an untracked orphan.
    let pendingFileCount: number | null = null;
    try {
      await processErasureFiles(this.erasureFiles, this.storage, this.logger, {
        userId: actor.userId,
      });
      pendingFileCount = await this.erasureFiles.countForUser(actor.userId);
    } catch {
      this.logger.error('could not check pending erasure file deletions', { userId: actor.userId });
    }

    this.logger.info('account anonymised', {
      userId: actor.userId,
      draftsRemoved,
      pendingFileCount,
    });

    return {
      erased: true,
      anonymisedAt,
      fileDeletionStatus: pendingFileCount === 0 ? 'complete' : 'pending',
      pendingFileCount,
      retainedRecords:
        'Approved documents and audit records remain with the organisation and may contain identifying information.',
    };
  }
}
