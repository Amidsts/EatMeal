export enum KycDocumentStatus {
  PENDING = "PENDING",
  APPROVED = "APPROVED",
  // terminal for now: a rejected document stays as is
  REJECTED = "REJECTED",
}

export enum KycProvider {
  YOUVERIFY = "YOUVERIFY",
}

export enum IdDocumentType {
  NIN = "NIN",
  INTERNATIONAL_PASSPORT = "INTERNATIONAL_PASSPORT",
  VOTERS_CARD = "VOTERS_CARD",
}
