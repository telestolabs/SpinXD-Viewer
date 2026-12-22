export interface SrtbReadIssue {
  path: string;
  message: string;
}

export class SrtbReadError extends Error {
  readonly issues: readonly SrtbReadIssue[];

  constructor(issues: readonly SrtbReadIssue[]) {
    super(
      `Could not read SRTB:\n${issues.map((issue) => `- ${issue.path}: ${issue.message}`).join("\n")}`,
    );
    this.name = "SrtbReadError";
    this.issues = issues;
  }
}
