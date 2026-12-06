import type { ErrorObject } from "ajv";
import { locationForPointer, type JsonSourceLocation } from "./json-source-map";

interface SchemaErrorParameters {
  additionalProperty?: string;
  missingProperty?: string;
}

interface SchemaErrorWithParent extends ErrorObject {
  parentSchema?: { properties?: Record<string, unknown> };
}

const surveyObservationProperties = [
  "body_class",
  "color",
  "visual_description",
  "surface_gravity_g",
] as const;
const surveyedBodyKinds = new Set(["planet", "dwarf_planet", "moon"]);

function errorPointer(error: ErrorObject): string {
  const parameters = error.params as SchemaErrorParameters;
  if (
    error.keyword === "additionalProperties" &&
    parameters.additionalProperty
  ) {
    return `${error.instancePath}/${parameters.additionalProperty.replaceAll("~", "~0").replaceAll("/", "~1")}`;
  }
  return error.instancePath;
}

function valueAtPointer(candidate: unknown, pointer: string): unknown {
  if (!pointer) return candidate;
  let value = candidate;
  for (const token of pointer.slice(1).split("/")) {
    if (!value || typeof value !== "object") return undefined;
    value = (value as Record<string, unknown>)[
      token.replaceAll("~1", "/").replaceAll("~0", "~")
    ];
  }
  return value;
}

const entityProperties = {
  character: new Set([
    "id",
    "name",
    "gender",
    "species_id",
    "parent_id",
    "other_parent_id",
    "parent_source",
    "replicant_of",
    "description",
    "current_state",
    "picture_id",
    "aliases",
    "birth_date",
    "birth_chapter",
    "status_events",
    "first_mentioned",
  ]),
  species: new Set([
    "id",
    "name",
    "description",
    "picture_id",
    "homeworld_id",
    "aliases",
    "first_mentioned",
  ]),
  technology: new Set([
    "id",
    "name",
    "description",
    "aliases",
    "first_mentioned",
  ]),
  organization: new Set([
    "id",
    "name",
    "description",
    "current_state",
    "aliases",
    "first_mentioned",
  ]),
  vessel: new Set([
    "id",
    "name",
    "description",
    "current_state",
    "aliases",
    "first_mentioned",
  ]),
  event: new Set([
    "id",
    "name",
    "location_id",
    "picture_id",
    "date",
    "description",
    "participant_ids",
    "aliases",
    "first_mentioned",
  ]),
  location: new Set([
    "id",
    "name",
    "kind",
    "description",
    "state",
    "body_class",
    "color",
    "visual_description",
    "surface_gravity_g",
    "orbital_order",
    "map_status",
    "parent_location_id",
    "parent_relation",
    "astronomy_object_id",
    "origin_location_id",
    "destination_location_id",
    "initial_destination_location_id",
    "course_change",
    "aliases",
    "first_mentioned",
  ]),
} as const;

/**
 * The properties an entity at `pointer` may carry. Zero-state entities
 * (`/entities/…`) cannot carry the chapter-only `first_mentioned` (ADR-0032).
 */
function entityPropertiesAt(
  entityType: keyof typeof entityProperties,
  pointer: string,
): ReadonlySet<string> {
  const properties = entityProperties[entityType];
  if (!pointer.startsWith("/entities/")) return properties;
  return new Set([...properties].filter((name) => name !== "first_mentioned"));
}

function isRelevantEntityError(
  error: ErrorObject,
  candidate: unknown,
): boolean {
  // A property the schema forbids outright, such as a zero-state
  // `first_mentioned`, always describes the input.
  if (error.keyword === "false schema") return true;
  const pointer = errorPointer(error);
  const itemMatch = /^\/(?:introducing|entities)\/(\d+)(?:\/([^/]+))?/.exec(
    pointer,
  );
  if (!itemMatch) return true;
  const item = valueAtPointer(
    candidate,
    pointer.startsWith("/entities/")
      ? `/entities/${itemMatch[1]}`
      : `/introducing/${itemMatch[1]}`,
  );
  const id =
    item && typeof item === "object"
      ? (item as Record<string, unknown>).id
      : undefined;
  if (typeof id !== "string") return true;
  const entityType = id.split(":", 1)[0];
  if (!(entityType in entityProperties)) return true;
  const properties = entityPropertiesAt(
    entityType as keyof typeof entityProperties,
    pointer,
  );
  const parameters = error.params as SchemaErrorParameters;
  if (error.keyword === "required")
    return properties.has(parameters.missingProperty ?? "");
  if (error.keyword === "additionalProperties")
    return !properties.has(parameters.additionalProperty ?? "");
  if (error.keyword === "pattern" && itemMatch[2] === "id") {
    return error.message?.includes(`^${entityType}:`) ?? false;
  }
  return !itemMatch[2] || properties.has(itemMatch[2]);
}

/** Removes summary and alternate-entity-branch errors that do not describe the input. */
export function actionableSchemaErrors(
  errors: readonly ErrorObject[],
  candidate: unknown,
): ErrorObject[] {
  return errors.filter(
    (error) =>
      !["oneOf", "anyOf", "if", "not"].includes(error.keyword) &&
      isRelevantEntityError(error, candidate),
  );
}

function editDistance(left: string, right: string): number {
  const previous = Array.from(
    { length: right.length + 1 },
    (_, index) => index,
  );
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    let diagonal = previous[0]!;
    previous[0] = leftIndex;
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const above = previous[rightIndex]!;
      previous[rightIndex] = Math.min(
        previous[rightIndex - 1]! + 1,
        above + 1,
        diagonal + (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return previous[right.length]!;
}

function knownProperties(error: ErrorObject, candidate: unknown): string[] {
  const itemMatch = /^\/(?:introducing|entities)\/(\d+)/.exec(
    error.instancePath,
  );
  if (itemMatch) {
    const item = valueAtPointer(candidate, itemMatch[0]);
    const id =
      item && typeof item === "object"
        ? (item as Record<string, unknown>).id
        : undefined;
    if (typeof id === "string") {
      const entityType = id.split(":", 1)[0];
      if (entityType in entityProperties)
        return [
          ...entityPropertiesAt(
            entityType as keyof typeof entityProperties,
            error.instancePath,
          ),
        ];
    }
  }

  const parentSchema = (error as SchemaErrorWithParent).parentSchema;
  return Object.keys(parentSchema?.properties ?? {});
}

function propertySuggestions(error: ErrorObject, candidate: unknown): string[] {
  const property = (error.params as SchemaErrorParameters).additionalProperty;
  if (!property) return [];
  return knownProperties(error, candidate)
    .sort(
      (left, right) =>
        editDistance(property, left) - editDistance(property, right) ||
        left.localeCompare(right),
    )
    .slice(0, 3);
}

function humanMessage(error: ErrorObject, candidate: unknown): string {
  const parameters = error.params as SchemaErrorParameters;
  if (error.keyword === "additionalProperties") {
    const suggestions = propertySuggestions(error, candidate);
    const hint =
      suggestions.length > 0 ? `; did you mean: ${suggestions.join(", ")}` : "";
    return `unexpected property "${parameters.additionalProperty}"${hint}`;
  }
  if (error.keyword === "required") {
    return `missing required property "${parameters.missingProperty}"`;
  }
  if (error.keyword === "minLength") return "must not be empty";
  if (error.keyword === "false schema") return "is not allowed here";
  return error.message ?? "is invalid";
}

export interface FormattedSchemaDiagnostic {
  location: JsonSourceLocation;
  message: string;
}

function misplacedSurveyPropertyDiagnostics(
  candidate: unknown,
  locations: ReadonlyMap<string, JsonSourceLocation>,
): FormattedSchemaDiagnostic[] {
  const diagnostics: FormattedSchemaDiagnostic[] = [];
  const visit = (value: unknown, pointer: string) => {
    if (Array.isArray(value)) {
      value.forEach((child, index) => visit(child, `${pointer}/${index}`));
      return;
    }
    if (!value || typeof value !== "object") return;
    const record = value as Record<string, unknown>;
    const kind = record.kind;
    if (typeof kind === "string" && !surveyedBodyKinds.has(kind)) {
      for (const property of surveyObservationProperties) {
        if (!Object.hasOwn(record, property) || record[property] === null)
          continue;
        const propertyPointer = `${pointer}/${property}`;
        diagnostics.push({
          location: locationForPointer(locations, propertyPointer),
          message: `${propertyPointer || "/"}: survey property "${property}" requires effective location kind planet, dwarf_planet, or moon; got ${kind}`,
        });
      }
    }
    for (const [property, child] of Object.entries(record)) {
      visit(child, `${pointer}/${property}`);
    }
  };
  visit(candidate, "");
  return diagnostics;
}

export function formatSchemaDiagnostics(
  errors: readonly ErrorObject[],
  candidate: unknown,
  locations: ReadonlyMap<string, JsonSourceLocation>,
): FormattedSchemaDiagnostic[] {
  const seen = new Set<string>();
  const placementDiagnostics = misplacedSurveyPropertyDiagnostics(
    candidate,
    locations,
  );
  for (const diagnostic of placementDiagnostics) seen.add(diagnostic.message);
  const actionableErrors = actionableSchemaErrors(errors, candidate);
  const reportedErrors =
    actionableErrors.length > 0
      ? actionableErrors
      : placementDiagnostics.length > 0
        ? []
        : errors;
  return [
    ...placementDiagnostics,
    ...reportedErrors.flatMap((error) => {
      const pointer = errorPointer(error);
      const message = `${pointer || "/"}: ${humanMessage(error, candidate)}`;
      if (seen.has(message)) return [];
      seen.add(message);
      return [{ location: locationForPointer(locations, pointer), message }];
    }),
  ];
}
