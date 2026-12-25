import type { Identifier } from "../identity";

export class PlaceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class PlaceNotFoundError extends PlaceError {
  constructor(readonly placeId: string) {
    super(`Place ${placeId} was not found`);
  }
}

export class InvalidPlaceStateError extends PlaceError {}

export class PlaceValidationError extends PlaceError {}

/** An identifier (Facebook page, phone, ...) in the request already belongs to another place. */
export class DuplicateIdentifierError extends PlaceError {
  constructor(
    readonly identifier: Identifier,
    readonly existing: { id: string; name: string; slug: string; destinationId: string },
  ) {
    super(`${identifier.kind} "${identifier.valueNormalized}" already belongs to "${existing.name}" (${existing.id})`);
  }
}

/** The staff member may not do this in the place's destination. Callers should have checked already; this is the backstop. */
export class PlacePermissionError extends PlaceError {
  constructor(
    readonly action: string,
    readonly destinationId: string,
  ) {
    super(`Not allowed to ${action} in destination ${destinationId}`);
  }
}
