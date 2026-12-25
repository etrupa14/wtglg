export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** The input is not acceptable. Keys are `url` or `places.<position>.<field>`. */
export class ImportValidationError extends ImportError {
  constructor(
    message: string,
    readonly fieldErrors: Record<string, string> = {},
  ) {
    super(message);
  }
}

/** The staff member may not import into one of these destinations (or at all). */
export class ImportForbiddenError extends ImportError {
  constructor() {
    super("You can't import places into this destination.");
  }
}

/** This post was imported before; show it instead of duplicating (pass `allowDuplicateUrl` to add more places to it). */
export class ImportDuplicateUrlError extends ImportError {
  constructor(readonly existingImportId: string) {
    super("This post was already imported. Open the earlier import, or import anyway to add more places from it.");
  }
}
