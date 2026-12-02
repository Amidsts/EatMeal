export type IngestedFile = {
  url: string; // stable S3 object URL, stored on the owning row
  key: string;
  mimeType: string;
  sizeBytes: number;
};
