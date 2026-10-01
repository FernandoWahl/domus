export interface Env {
  STREAMING_INTAKE_URL: string;
  STREAMING_INTAKE_SECRET: string;
}

export type Service = "netflix" | "disney" | "prime" | "hbomax";

export interface ExtractedCode {
  code: string;
  type: "code" | "link";
}
