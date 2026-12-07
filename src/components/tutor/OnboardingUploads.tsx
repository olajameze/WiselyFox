"use client";

import { useState } from "react";
import { saveTutorOnboardingAction } from "@/features/tutors/actions/tutor-onboarding.actions";
import {
  TUTOR_DOCUMENT_TYPES,
  type TutorDocumentType,
} from "@/features/tutors/lib/tutor-document-policy";
import styles from "./OnboardingUploads.module.css";

interface DocState {
  uploaded: boolean;
  name: string | null;
  uploading: boolean;
  error: string | null;
}

interface OnboardingUploadsProps {
  initialPhotoIdUploaded?: boolean;
  initialProofOfAddressUploaded?: boolean;
  initialCvUploaded?: boolean;
  isVerified?: boolean;
  onSuccess?: () => void;
}

const documentDetails: Record<
  TutorDocumentType,
  { label: string; description: string; accept: string }
> = {
  photoId: {
    label: "Government photo ID",
    description: "Valid passport or UK driving licence showing your legal name.",
    accept: ".pdf,.png,.jpg,.jpeg,.webp",
  },
  proofOfAddress: {
    label: "Proof of address",
    description: "Recent utility, council tax, or bank statement dated within the last three months.",
    accept: ".pdf,.png,.jpg,.jpeg,.webp",
  },
  cv: {
    label: "CV",
    description: "PDF only, up to 5MB.",
    accept: ".pdf,application/pdf",
  },
};

export function OnboardingUploads({
  initialPhotoIdUploaded = false,
  initialProofOfAddressUploaded = false,
  initialCvUploaded = false,
  isVerified = false,
  onSuccess,
}: OnboardingUploadsProps) {
  const [photoId, setPhotoId] = useState<DocState>({
    uploaded: initialPhotoIdUploaded,
    name: null,
    uploading: false,
    error: null,
  });
  const [proofOfAddress, setProofOfAddress] = useState<DocState>({
    uploaded: initialProofOfAddressUploaded,
    name: null,
    uploading: false,
    error: null,
  });
  const [cv, setCv] = useState<DocState>({
    uploaded: initialCvUploaded,
    name: null,
    uploading: false,
    error: null,
  });
  const [dragOverKey, setDragOverKey] = useState<TutorDocumentType | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  function getSetter(docType: TutorDocumentType) {
    switch (docType) {
      case "photoId":
        return setPhotoId;
      case "proofOfAddress":
        return setProofOfAddress;
      case "cv":
        return setCv;
    }
  }

  async function handleFileUpload(file: File, docType: TutorDocumentType) {
    const setter = getSetter(docType);
    setter((previous) => ({ ...previous, uploading: true, error: null }));
    setGlobalError(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("documentType", docType);

      const response = await fetch("/api/tutor/documents", {
        method: "POST",
        body: formData,
      });
      const data = (await response.json()) as { uploaded?: boolean; error?: string };

      if (!response.ok || !data.uploaded) {
        throw new Error(data.error ?? "Upload failed. Please try again.");
      }

      setter({
        uploaded: true,
        name: file.name,
        uploading: false,
        error: null,
      });
    } catch (error) {
      setter((previous) => ({
        ...previous,
        uploading: false,
        error: error instanceof Error ? error.message : "Upload failed. Please try again.",
      }));
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setGlobalError(null);

    if (!photoId.uploaded || !proofOfAddress.uploaded || !cv.uploaded) {
      setGlobalError("Please upload your photo ID, proof of address, and CV before submitting.");
      return;
    }

    setSubmitting(true);
    const result = await saveTutorOnboardingAction();
    setSubmitting(false);

    if (!result.success) {
      setGlobalError(result.error);
      return;
    }

    setSubmitted(true);
    onSuccess?.();
  }

  const documents: Record<TutorDocumentType, DocState> = {
    photoId,
    proofOfAddress,
    cv,
  };
  const allUploaded = TUTOR_DOCUMENT_TYPES.every((type) => documents[type].uploaded);
  const anyUploading = TUTOR_DOCUMENT_TYPES.some((type) => documents[type].uploading);

  if (isVerified) {
    return (
      <div className={styles.wizardCard}>
        <div className={styles.successCard}>
          <h2 className={styles.wizardTitle}>Verification complete</h2>
          <p className={styles.wizardSubtitle}>
            Verification documents are private and available only to authorized reviewers. They are scheduled for
            deletion 48 hours after a decision; daily processing may take up to about 72 hours.
          </p>
        </div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className={styles.wizardCard}>
        <div className={styles.successCard}>
          <h2 className={styles.wizardTitle}>Documents submitted</h2>
          <p className={styles.wizardSubtitle}>
            Your files are private and available only to authorized verification reviewers. Once a decision is
            recorded, they are scheduled for deletion after 48 hours; daily processing may take up to about 72 hours.
          </p>
          <div className={styles.noticeBanner} style={{ marginTop: "1.5rem" }}>
            Your tutor workspace remains restricted until an authorized reviewer approves your profile.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.wizardCard}>
      <header className={styles.wizardHeader}>
        <h2 className={styles.wizardTitle}>Tutor verification documents</h2>
        <p className={styles.wizardSubtitle}>
          Upload a photo ID, proof of address, and CV for review. DBS is not required.
        </p>
      </header>

      <div className={styles.noticeBanner}>
        Files are stored privately and can be viewed only by authorized verification reviewers. They are scheduled
        for deletion 48 hours after a decision; daily processing may take up to about 72 hours.
      </div>

      {globalError && <div className={styles.errorMessage} role="alert">{globalError}</div>}

      <form onSubmit={handleSubmit}>
        <div className={styles.documentsGrid}>
          {TUTOR_DOCUMENT_TYPES.map((docType) => {
            const details = documentDetails[docType];
            const state = documents[docType];
            return (
              <div
                key={docType}
                className={[
                  styles.docItem,
                  dragOverKey === docType ? styles.docItemDragging : "",
                  state.uploaded ? styles.docItemUploaded : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragOverKey(docType);
                }}
                onDragLeave={() => setDragOverKey(null)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragOverKey(null);
                  const file = event.dataTransfer.files?.[0];
                  if (file) void handleFileUpload(file, docType);
                }}
              >
                <div className={styles.docHeader}>
                  <span className={styles.docLabel}>{details.label}</span>
                  <span
                    className={[
                      styles.docStatusBadge,
                      state.uploaded ? styles.docStatusUploaded : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {state.uploading ? "Uploading..." : state.uploaded ? "Attached" : "Required"}
                  </span>
                </div>
                <p className={styles.docDesc}>{details.description}</p>
                <div className={styles.dropZoneAction}>
                  <label className={styles.uploadTriggerBtn}>
                    <span>{state.uploaded ? "Replace file" : "Choose file or drop here"}</span>
                    <input
                      type="file"
                      className={styles.fileInput}
                      accept={details.accept}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) void handleFileUpload(file, docType);
                        event.target.value = "";
                      }}
                    />
                  </label>
                  {(state.name || state.uploaded) && (
                    <span className={styles.fileName}>{state.name ?? "File attached"}</span>
                  )}
                </div>
                {state.error && <p className={styles.errorMessage} role="alert">{state.error}</p>}
              </div>
            );
          })}
        </div>

        <button
          type="submit"
          className={styles.submitBtn}
          disabled={!allUploaded || anyUploading || submitting}
        >
          {submitting ? "Submitting for review..." : "Submit verification documents"}
        </button>
      </form>
    </div>
  );
}

export default OnboardingUploads;
