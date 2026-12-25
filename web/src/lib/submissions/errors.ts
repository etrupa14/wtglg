export class SubmissionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** The input is not acceptable. `fieldErrors` is keyed by form field name, in words a visitor can act on. */
export class SubmissionValidationError extends SubmissionError {
  constructor(
    message: string,
    readonly fieldErrors: Record<string, string> = {},
  ) {
    super(message);
  }
}

/** Too many submissions from this guest or address. */
export class SubmissionRateLimitError extends SubmissionError {
  constructor() {
    super("You've sent a lot of suggestions today. Please try again tomorrow.");
  }
}

export class SubmissionNotFoundError extends SubmissionError {
  constructor(readonly submissionId: string) {
    super(`Submission ${submissionId} was not found`);
  }
}

/** The submission was already decided, or the action does not apply to its kind. */
export class SubmissionStateError extends SubmissionError {}

/** The staff member may not review submissions in this destination. */
export class SubmissionForbiddenError extends SubmissionError {
  constructor() {
    super("You can't review submissions for this destination.");
  }
}
