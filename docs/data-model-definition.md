# Narrative data-model definition

Status: Done
Schema dialect: JSON Schema Draft 2020-12
Last updated: 2026-07-28

## Purpose and scope

This document defines the canonical JSON vocabulary for future narrative data.
Every record type uses JSON Schema Draft 2020-12 and reuses the scalar definitions in
this document rather than redefining their syntax. The first definitions are `date` and
`chapter`.

This document does not add book-derived records or source text. It records only
the data contract needed before those records are authored. ADR-0001, as refined by
ADR-0003, ADR-0005, ADR-0006, ADR-0007 as superseded by ADR-0014, ADR-0009,
ADR-0013, ADR-0015, and ADR-0026 are binding for the chapter-authored source and
generated-projection boundary.

## Shared JSON Schema definitions

The canonical machine-readable schema is
`data/schema/narrative-data-model.schema.json`. It uses JSON Schema Draft 2020-12;
the identical listing below documents its shared definitions.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://bobiverse.local/schema/narrative-data-model.json",
  "$defs": {
    "date": {
      "type": "string",
      "pattern": "^[1-9][0-9]{3}(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12][0-9]|3[01]))?)?(?:\\.(?:0|[1-9][0-9]*))?$",
      "description": "Four-digit positive Gregorian year, optionally with month/day precision and a non-negative ordering suffix. Gregorian day validity is enforced semantically."
    },
    "chapter": {
      "type": "string",
      "pattern": "^[1-9][0-9]*\\.[1-9][0-9]*$",
      "description": "Visible chapter reference: positive book number followed by positive chapter number."
    },
    "description": {
      "type": "string",
      "minLength": 1,
      "description": "Original, reader-visible plain-text summary with optional inline entity links (ADR-0029); never copied book text or Markdown."
    },
    "state": {
      "type": "string",
      "minLength": 1,
      "description": "One or two concise sentences describing only the condition as of the write's effective date (effective_date or the chapter date), as plain text with optional inline entity links (ADR-0029); no controlled vocabulary is imposed."
    },
    "entity_id": {
      "type": "string",
      "pattern": "^[a-z][a-z0-9_]*:[a-z0-9][a-z0-9-]*$",
      "description": "Globally unique, type-prefixed entity identifier."
    },
    "mention_target_id": {
      "anyOf": [
        { "$ref": "#/$defs/character_id" },
        { "$ref": "#/$defs/event_id" },
        { "$ref": "#/$defs/location_id" },
        { "$ref": "#/$defs/organization_id" },
        { "$ref": "#/$defs/species_id" },
        { "$ref": "#/$defs/technology_id" },
        { "$ref": "#/$defs/vessel_id" }
      ],
      "description": "A previously visible direct narrative entity or location eligible for a supplemental chapter mention; from Chapter 1.14 onward, eligibility requires absence from every other typed chapter reference."
    },
    "character_id": {
      "type": "string",
      "pattern": "^character:[a-z0-9][a-z0-9-]*$",
      "description": "Globally unique reference to a character entity."
    },
    "species_id": {
      "type": "string",
      "pattern": "^species:[a-z0-9][a-z0-9-]*$",
      "description": "Globally unique reference to a species entity."
    },
    "technology_id": {
      "type": "string",
      "pattern": "^technology:[a-z0-9][a-z0-9-]*$",
      "description": "Globally unique reference to a technology entity."
    },
    "organization_id": {
      "type": "string",
      "pattern": "^organization:[a-z0-9][a-z0-9-]*$",
      "description": "Globally unique reference to an organization entity."
    },
    "vessel_id": {
      "type": "string",
      "pattern": "^vessel:[a-z0-9][a-z0-9-]*$",
      "description": "Globally unique reference to a vessel entity."
    },
    "asset_id": {
      "type": "string",
      "pattern": "^asset:[a-z0-9][a-z0-9-]*$",
      "description": "Globally unique reference to a manually curated asset."
    },
    "asset": {
      "type": "object",
      "required": ["id", "path", "role", "source"],
      "properties": {
        "id": { "$ref": "#/$defs/asset_id" },
        "path": {
          "type": "string",
          "pattern": "^assets/(?:[A-Za-z0-9][A-Za-z0-9._-]*/)*[A-Za-z0-9][A-Za-z0-9._-]*$",
          "description": "Safe static path below public/assets, relative to public."
        },
        "role": {
          "enum": [
            "illustration",
            "body_surface",
            "species_icon",
            "system_marker_icon"
          ],
          "description": "Required compatibility role for every static asset consumer."
        },
        "source": {
          "type": "string",
          "minLength": 1,
          "description": "Plain-text provenance or rights note for this static file."
        }
      },
      "additionalProperties": false
    },
    "event_id": {
      "type": "string",
      "pattern": "^event:[a-z0-9][a-z0-9-]*$",
      "description": "Globally unique reference to an event entity."
    },
    "location_id": {
      "type": "string",
      "pattern": "^location:[a-z0-9][a-z0-9-]*$",
      "description": "Globally unique reference to a location entity."
    },
    "location_kind": {
      "enum": [
        "star_system",
        "star",
        "planet",
        "dwarf_planet",
        "moon",
        "asteroid_belt",
        "kuiper_belt",
        "oort_cloud",
        "locale",
        "megastructure",
        "transit"
      ]
    },
    "body_class": {
      "enum": ["rocky", "icy", "dwarf_planet", "gas_giant", "ice_giant"],
      "description": "Source-supported broad class of a surveyed planet, dwarf planet, or moon."
    },
    "survey_color": {
      "type": "string",
      "minLength": 1,
      "description": "Source-faithful free-form colour description for a surveyed planetary body; never an invented renderer value."
    },
    "visual_description": {
      "type": "string",
      "minLength": 1,
      "description": "Original reader-visible prose limited to the surveyed body's visible appearance."
    },
    "surface_gravity_g": {
      "type": "number",
      "exclusiveMinimum": 0,
      "maximum": 1.7976931348623157e308,
      "description": "Source-supported numeric surface gravity in canonical Earth gravities."
    },
    "orbital_order": {
      "type": "integer",
      "minimum": 1,
      "maximum": 9007199254740991,
      "description": "Non-metric schematic ordering key for a flat location whose effective parent relation is orbits."
    },
    "parent_relation": {
      "enum": ["member_of_system", "orbits", "located_on", "contained_in"]
    },
    "astronomy_object_id": {
      "type": "string",
      "minLength": 1,
      "description": "Canonical ID of a reviewed astronomy-system record."
    },
    "unmapped_map_status": {
      "const": "unmapped",
      "description": "Explicitly states that no map placement is known."
    },
    "appearance": {
      "type": "object",
      "required": ["character_id", "role"],
      "properties": {
        "character_id": {
          "$ref": "#/$defs/character_id"
        },
        "role": { "enum": ["lead", "other"] },
        "location_id": { "$ref": "#/$defs/location_id" },
        "route": { "$ref": "#/$defs/travel_route" },
        "origin_location_id": {
          "$ref": "#/$defs/location_id",
          "description": "Launch origin: on a character's earliest (introducing) appearance only, the location they set out from to reach this appearance's location, when the chapter says so. Draws the initial travel leg origin -> location at this chapter, with no earlier chapter; must differ from the appearance's location and lie in a mapped star system at this chapter's moment."
        },
        "notable_journey": {
          "const": true,
          "description": "PDM-33: the leg arriving at this appearance is a hand-picked notable journey, drawn in the Bob exploration map layer even when it is not a first arrival. Works for straight and ADR-0037 routed legs alike; omit rather than false."
        }
      },
      "additionalProperties": false
    },
    "travel_route": {
      "type": "object",
      "description": "ADR-0037: the non-direct shape of the leg that arrives at this appearance. Qualitative tokens and mapped location IDs only, never coordinates. Absent means a straight leg.",
      "properties": {
        "shape": {
          "enum": ["arc", "via"],
          "description": "arc: one smooth schematic bow; via: through the named via_location_ids."
        },
        "bow": {
          "enum": ["slight", "wide"],
          "description": "How far an arc bows from the straight line, as a qualitative token."
        },
        "bow_away_from_location_id": {
          "$ref": "#/$defs/location_id",
          "description": "A mapped location the arc bows away from; never an endpoint."
        },
        "bow_toward_location_id": {
          "$ref": "#/$defs/location_id",
          "description": "A mapped location the arc bows toward; never an endpoint."
        },
        "via_location_ids": {
          "type": "array",
          "minItems": 1,
          "uniqueItems": true,
          "items": { "$ref": "#/$defs/location_id" },
          "description": "Ordered mapped locations the path passes, only where the chapter names them."
        },
        "transit_location_id": {
          "$ref": "#/$defs/location_id",
          "description": "The transit location of a journey whose course changed (location_update course_change); the leg is drawn from its origin through the turn."
        }
      },
      "oneOf": [
        {
          "required": ["shape"],
          "not": { "required": ["transit_location_id"] }
        },
        {
          "required": ["transit_location_id"],
          "not": {
            "anyOf": [
              { "required": ["shape"] },
              { "required": ["bow"] },
              { "required": ["bow_away_from_location_id"] },
              { "required": ["bow_toward_location_id"] },
              { "required": ["via_location_ids"] }
            ]
          }
        }
      ],
      "allOf": [
        {
          "if": {
            "required": ["shape"],
            "properties": { "shape": { "const": "arc" } }
          },
          "then": {
            "required": ["bow"],
            "oneOf": [
              { "required": ["bow_away_from_location_id"] },
              { "required": ["bow_toward_location_id"] }
            ],
            "not": { "required": ["via_location_ids"] }
          }
        },
        {
          "if": {
            "required": ["shape"],
            "properties": { "shape": { "const": "via" } }
          },
          "then": {
            "required": ["via_location_ids"],
            "not": {
              "anyOf": [
                { "required": ["bow"] },
                { "required": ["bow_away_from_location_id"] },
                { "required": ["bow_toward_location_id"] }
              ]
            }
          }
        }
      ],
      "additionalProperties": false
    },
    "course_change": {
      "type": "object",
      "required": ["turn"],
      "properties": {
        "turn": {
          "enum": ["early", "midway", "late"],
          "description": "Roughly where along the old heading the journey turned, as a qualitative token."
        }
      },
      "additionalProperties": false,
      "description": "ADR-0037: this update's destination_location_id is a mid-flight course change. Only on updates of transit locations, or (ADR-0040) on a transit introduction beside initial_destination_location_id; at most once per journey."
    },
    "status_event": {
      "type": "object",
      "required": ["date", "kind"],
      "properties": {
        "date": { "$ref": "#/$defs/date" },
        "kind": {
          "type": "string",
          "enum": ["died", "restored_from_backup"]
        },
        "backup_date": { "$ref": "#/$defs/date" },
        "event_id": { "$ref": "#/$defs/event_id" }
      },
      "additionalProperties": false
    },
    "status_events": {
      "type": "array",
      "minItems": 1,
      "items": { "$ref": "#/$defs/status_event" }
    },
    "character": {
      "type": "object",
      "required": ["id", "name"],
      "dependentRequired": { "parent_source": ["parent_id"] },
      "properties": {
        "id": { "$ref": "#/$defs/character_id" },
        "first_mentioned": {
          "$ref": "#/$defs/chapter",
          "description": "Chapter introductions only (ADR-0032): the chapter of this entity's first mention, copied from its promoted candidate's first mention. Its story date is that chapter's header date. It must be earlier than the introducing chapter. Zero-state entities never carry it."
        },
        "name": { "type": "string", "minLength": 1 },
        "gender": { "type": "string", "minLength": 1 },
        "species_id": { "$ref": "#/$defs/species_id" },
        "parent_id": { "$ref": "#/$defs/character_id" },
        "parent_source": {
          "enum": ["chapter", "genealogy_supplement"],
          "description": "ADR-0039: provenance of this record's parent_id. Only alongside parent_id; never projected or shown."
        },
        "replicant_of": {
          "$ref": "#/$defs/character_id",
          "description": "ADR-0035: the original whose mind this character is a replicant of (every Bob: character:robert-johansson), not the copy source (parent_id). Identity, gated by Read through only."
        },
        "description": {
          "$ref": "#/$defs/description",
          "description": "Who this character is: a stable identity blurb (about 300 characters as a guideline, not a hard limit). Distinct from current_state, which is the condition as of the write's effective date. Optional inline entity links (ADR-0029) are allowed."
        },
        "current_state": { "$ref": "#/$defs/state" },
        "picture_id": { "$ref": "#/$defs/asset_id" },
        "aliases": {
          "type": "array",
          "items": { "type": "string", "minLength": 1 },
          "uniqueItems": true
        },
        "birth_date": { "$ref": "#/$defs/date" },
        "birth_chapter": { "$ref": "#/$defs/chapter" },
        "status_events": { "$ref": "#/$defs/status_events" }
      },
      "additionalProperties": false
    },
    "character_update": {
      "type": "object",
      "required": ["entity_id"],
      "if": { "required": ["parent_source"] },
      "then": {
        "required": ["parent_id"],
        "properties": { "parent_id": { "$ref": "#/$defs/character_id" } }
      },
      "properties": {
        "entity_id": { "$ref": "#/$defs/character_id" },
        "effective_date": { "$ref": "#/$defs/date" },
        "supersedes": {
          "const": true,
          "description": "Only on a back-dated update (effective_date earlier than the chapter date) whose current_state replaces, rather than keeps, the sentences of an earlier-read state of the same date. Checked by narrative:validate; never affects projection."
        },
        "name": { "type": "string", "minLength": 1 },
        "gender": { "type": ["string", "null"], "minLength": 1 },
        "species_id": {
          "anyOf": [{ "$ref": "#/$defs/species_id" }, { "type": "null" }]
        },
        "parent_id": {
          "anyOf": [{ "$ref": "#/$defs/character_id" }, { "type": "null" }]
        },
        "parent_source": {
          "enum": ["chapter", "genealogy_supplement"],
          "description": "ADR-0039: provenance of this update's parent_id, which must then be a character_id, not null."
        },
        "replicant_of": {
          "anyOf": [{ "$ref": "#/$defs/character_id" }, { "type": "null" }],
          "description": "ADR-0035: the original whose mind this character is a replicant of, not the copy source. Null clears it."
        },
        "description": {
          "anyOf": [{ "$ref": "#/$defs/description" }, { "type": "null" }],
          "description": "Who this character is: a stable identity blurb (about 300 characters as a guideline, not a hard limit). Distinct from current_state, which is the condition as of the write's effective date. Null clears the prior value. Optional inline entity links (ADR-0029) are allowed."
        },
        "current_state": {
          "anyOf": [{ "$ref": "#/$defs/state" }, { "type": "null" }]
        },
        "picture_id": {
          "anyOf": [{ "$ref": "#/$defs/asset_id" }, { "type": "null" }]
        },
        "aliases": {
          "type": ["array", "null"],
          "items": { "type": "string", "minLength": 1 },
          "uniqueItems": true
        },
        "birth_date": {
          "anyOf": [{ "$ref": "#/$defs/date" }, { "type": "null" }]
        },
        "birth_chapter": {
          "anyOf": [{ "$ref": "#/$defs/chapter" }, { "type": "null" }]
        },
        "status_events": { "$ref": "#/$defs/status_events" }
      },
      "anyOf": [
        { "required": ["name"] },
        { "required": ["gender"] },
        { "required": ["species_id"] },
        { "required": ["parent_id"] },
        { "required": ["replicant_of"] },
        { "required": ["description"] },
        { "required": ["current_state"] },
        { "required": ["picture_id"] },
        { "required": ["aliases"] },
        { "required": ["birth_date"] },
        { "required": ["birth_chapter"] },
        { "required": ["status_events"] }
      ],
      "additionalProperties": false
    },
    "species": {
      "type": "object",
      "required": ["id", "name"],
      "properties": {
        "id": { "$ref": "#/$defs/species_id" },
        "first_mentioned": {
          "$ref": "#/$defs/chapter",
          "description": "Chapter introductions only (ADR-0032): the chapter of this entity's first mention, copied from its promoted candidate's first mention. Its story date is that chapter's header date. It must be earlier than the introducing chapter. Zero-state entities never carry it."
        },
        "name": { "type": "string", "minLength": 1 },
        "aliases": {
          "type": "array",
          "items": { "type": "string", "minLength": 1 },
          "uniqueItems": true
        },
        "description": { "$ref": "#/$defs/description" },
        "picture_id": { "$ref": "#/$defs/asset_id" },
        "homeworld_id": { "$ref": "#/$defs/location_id" }
      },
      "additionalProperties": false
    },
    "species_update": {
      "type": "object",
      "required": ["entity_id"],
      "properties": {
        "entity_id": { "$ref": "#/$defs/species_id" },
        "effective_date": { "$ref": "#/$defs/date" },
        "name": { "type": "string", "minLength": 1 },
        "aliases": {
          "type": ["array", "null"],
          "items": { "type": "string", "minLength": 1 },
          "uniqueItems": true
        },
        "description": {
          "anyOf": [{ "$ref": "#/$defs/description" }, { "type": "null" }]
        },
        "picture_id": {
          "anyOf": [{ "$ref": "#/$defs/asset_id" }, { "type": "null" }]
        },
        "homeworld_id": {
          "anyOf": [{ "$ref": "#/$defs/location_id" }, { "type": "null" }]
        }
      },
      "anyOf": [
        { "required": ["name"] },
        { "required": ["aliases"] },
        { "required": ["description"] },
        { "required": ["picture_id"] },
        { "required": ["homeworld_id"] }
      ],
      "additionalProperties": false
    },
    "technology": {
      "type": "object",
      "required": ["id", "name"],
      "properties": {
        "id": { "$ref": "#/$defs/technology_id" },
        "first_mentioned": {
          "$ref": "#/$defs/chapter",
          "description": "Chapter introductions only (ADR-0032): the chapter of this entity's first mention, copied from its promoted candidate's first mention. Its story date is that chapter's header date. It must be earlier than the introducing chapter. Zero-state entities never carry it."
        },
        "name": { "type": "string", "minLength": 1 },
        "aliases": {
          "type": "array",
          "items": { "type": "string", "minLength": 1 },
          "uniqueItems": true
        },
        "description": { "$ref": "#/$defs/description" }
      },
      "additionalProperties": false
    },
    "technology_update": {
      "type": "object",
      "required": ["entity_id"],
      "properties": {
        "entity_id": { "$ref": "#/$defs/technology_id" },
        "effective_date": { "$ref": "#/$defs/date" },
        "milestone": {
          "type": "string",
          "minLength": 1,
          "maxLength": 80,
          "pattern": "^[^\\[\\]]*$",
          "description": "ADR-0036: marks this update as a major update in the technology's Chronicle, with a short original plain-text label (no inline links). Update metadata: it is never an entity property."
        },
        "name": { "type": "string", "minLength": 1 },
        "aliases": {
          "type": ["array", "null"],
          "items": { "type": "string", "minLength": 1 },
          "uniqueItems": true
        },
        "description": {
          "anyOf": [{ "$ref": "#/$defs/description" }, { "type": "null" }]
        }
      },
      "anyOf": [
        { "required": ["name"] },
        { "required": ["description"] },
        { "required": ["aliases"] }
      ],
      "additionalProperties": false
    },
    "organization": {
      "type": "object",
      "required": ["id", "name"],
      "properties": {
        "id": { "$ref": "#/$defs/organization_id" },
        "first_mentioned": {
          "$ref": "#/$defs/chapter",
          "description": "Chapter introductions only (ADR-0032): the chapter of this entity's first mention, copied from its promoted candidate's first mention. Its story date is that chapter's header date. It must be earlier than the introducing chapter. Zero-state entities never carry it."
        },
        "name": { "type": "string", "minLength": 1 },
        "aliases": {
          "type": "array",
          "items": { "type": "string", "minLength": 1 },
          "uniqueItems": true
        },
        "description": { "$ref": "#/$defs/description" },
        "current_state": { "$ref": "#/$defs/state" }
      },
      "additionalProperties": false
    },
    "organization_update": {
      "type": "object",
      "required": ["entity_id"],
      "properties": {
        "entity_id": { "$ref": "#/$defs/organization_id" },
        "effective_date": { "$ref": "#/$defs/date" },
        "supersedes": {
          "const": true,
          "description": "Only on a back-dated update (effective_date earlier than the chapter date) whose current_state replaces, rather than keeps, the sentences of an earlier-read state of the same date. Checked by narrative:validate; never affects projection."
        },
        "name": { "type": "string", "minLength": 1 },
        "aliases": {
          "type": ["array", "null"],
          "items": { "type": "string", "minLength": 1 },
          "uniqueItems": true
        },
        "description": {
          "anyOf": [{ "$ref": "#/$defs/description" }, { "type": "null" }]
        },
        "current_state": {
          "anyOf": [{ "$ref": "#/$defs/state" }, { "type": "null" }]
        }
      },
      "anyOf": [
        { "required": ["name"] },
        { "required": ["aliases"] },
        { "required": ["description"] },
        { "required": ["current_state"] }
      ],
      "additionalProperties": false
    },
    "vessel": {
      "type": "object",
      "required": ["id", "name"],
      "properties": {
        "id": { "$ref": "#/$defs/vessel_id" },
        "first_mentioned": {
          "$ref": "#/$defs/chapter",
          "description": "Chapter introductions only (ADR-0032): the chapter of this entity's first mention, copied from its promoted candidate's first mention. Its story date is that chapter's header date. It must be earlier than the introducing chapter. Zero-state entities never carry it."
        },
        "name": { "type": "string", "minLength": 1 },
        "aliases": {
          "type": "array",
          "items": { "type": "string", "minLength": 1 },
          "uniqueItems": true
        },
        "description": { "$ref": "#/$defs/description" },
        "current_state": { "$ref": "#/$defs/state" }
      },
      "additionalProperties": false
    },
    "vessel_update": {
      "type": "object",
      "required": ["entity_id"],
      "properties": {
        "entity_id": { "$ref": "#/$defs/vessel_id" },
        "effective_date": { "$ref": "#/$defs/date" },
        "supersedes": {
          "const": true,
          "description": "Only on a back-dated update (effective_date earlier than the chapter date) whose current_state replaces, rather than keeps, the sentences of an earlier-read state of the same date. Checked by narrative:validate; never affects projection."
        },
        "name": { "type": "string", "minLength": 1 },
        "aliases": {
          "type": ["array", "null"],
          "items": { "type": "string", "minLength": 1 },
          "uniqueItems": true
        },
        "description": {
          "anyOf": [{ "$ref": "#/$defs/description" }, { "type": "null" }]
        },
        "current_state": {
          "anyOf": [{ "$ref": "#/$defs/state" }, { "type": "null" }]
        }
      },
      "anyOf": [
        { "required": ["name"] },
        { "required": ["aliases"] },
        { "required": ["description"] },
        { "required": ["current_state"] }
      ],
      "additionalProperties": false
    },
    "event": {
      "type": "object",
      "required": ["id", "name"],
      "properties": {
        "id": { "$ref": "#/$defs/event_id" },
        "first_mentioned": {
          "$ref": "#/$defs/chapter",
          "description": "Chapter introductions only (ADR-0032): the chapter of this entity's first mention, copied from its promoted candidate's first mention. Its story date is that chapter's header date. It must be earlier than the introducing chapter. Zero-state entities never carry it."
        },
        "name": { "type": "string", "minLength": 1 },
        "aliases": {
          "type": "array",
          "items": { "type": "string", "minLength": 1 },
          "uniqueItems": true
        },
        "location_id": { "$ref": "#/$defs/location_id" },
        "picture_id": { "$ref": "#/$defs/asset_id" },
        "date": { "$ref": "#/$defs/date" },
        "description": { "$ref": "#/$defs/description" },
        "participant_ids": {
          "type": "array",
          "items": { "$ref": "#/$defs/character_id" },
          "uniqueItems": true
        }
      },
      "additionalProperties": false
    },
    "event_update": {
      "type": "object",
      "required": ["entity_id"],
      "properties": {
        "entity_id": { "$ref": "#/$defs/event_id" },
        "name": { "type": "string", "minLength": 1 },
        "aliases": {
          "type": ["array", "null"],
          "items": { "type": "string", "minLength": 1 },
          "uniqueItems": true
        },
        "location_id": {
          "anyOf": [{ "$ref": "#/$defs/location_id" }, { "type": "null" }]
        },
        "picture_id": {
          "anyOf": [{ "$ref": "#/$defs/asset_id" }, { "type": "null" }]
        },
        "date": {
          "anyOf": [{ "$ref": "#/$defs/date" }, { "type": "null" }]
        },
        "description": {
          "anyOf": [{ "$ref": "#/$defs/description" }, { "type": "null" }]
        },
        "participant_ids": {
          "type": ["array", "null"],
          "items": { "$ref": "#/$defs/character_id" },
          "uniqueItems": true
        }
      },
      "anyOf": [
        { "required": ["name"] },
        { "required": ["aliases"] },
        { "required": ["location_id"] },
        { "required": ["picture_id"] },
        { "required": ["date"] },
        { "required": ["description"] },
        { "required": ["participant_ids"] }
      ],
      "additionalProperties": false
    },
    "baseline_location": {
      "type": "object",
      "required": ["id", "name", "kind"],
      "properties": {
        "id": { "$ref": "#/$defs/location_id" },
        "name": { "type": "string", "minLength": 1 },
        "kind": { "$ref": "#/$defs/location_kind" },
        "description": { "$ref": "#/$defs/description" },
        "state": { "$ref": "#/$defs/state" },
        "astronomy_object_id": { "$ref": "#/$defs/astronomy_object_id" },
        "parent_relation": { "$ref": "#/$defs/parent_relation" },
        "children": {
          "type": "array",
          "minItems": 1,
          "items": { "$ref": "#/$defs/baseline_location" }
        }
      },
      "allOf": [
        {
          "if": {
            "required": ["kind"],
            "properties": { "kind": { "const": "star_system" } }
          },
          "then": {
            "required": ["astronomy_object_id", "children"],
            "properties": {
              "id": { "const": "location:solar-system" },
              "name": { "const": "Solar System" },
              "astronomy_object_id": { "const": "sol" },
              "children": {
                "type": "array",
                "minItems": 1,
                "maxItems": 1,
                "items": { "$ref": "#/$defs/sol_star" }
              }
            },
            "not": { "required": ["parent_relation"] }
          }
        },
        {
          "if": {
            "required": ["kind"],
            "properties": { "kind": { "const": "star" } }
          },
          "then": {
            "required": ["parent_relation", "children"],
            "properties": {
              "id": { "const": "location:sol" },
              "name": { "const": "Sol" },
              "parent_relation": { "const": "member_of_system" },
              "children": {
                "type": "array",
                "minItems": 1,
                "items": { "$ref": "#/$defs/solar_orbital_body" }
              }
            },
            "not": { "required": ["astronomy_object_id"] }
          }
        },
        {
          "if": {
            "required": ["kind"],
            "properties": {
              "kind": { "enum": ["planet", "dwarf_planet"] }
            }
          },
          "then": {
            "required": ["parent_relation"],
            "properties": {
              "parent_relation": { "const": "orbits" },
              "children": {
                "type": "array",
                "minItems": 1,
                "items": { "$ref": "#/$defs/planetary_child" },
                "contains": {
                  "required": ["kind"],
                  "properties": { "kind": { "const": "moon" } }
                },
                "minContains": 0,
                "maxContains": 4
              }
            },
            "not": { "required": ["astronomy_object_id"] }
          }
        },
        {
          "if": {
            "required": ["kind"],
            "properties": { "kind": { "const": "moon" } }
          },
          "then": {
            "required": ["parent_relation"],
            "properties": {
              "parent_relation": { "const": "orbits" },
              "children": {
                "type": "array",
                "minItems": 1,
                "items": { "$ref": "#/$defs/surface_locale" }
              }
            },
            "not": { "required": ["astronomy_object_id"] }
          }
        },
        {
          "if": {
            "required": ["kind"],
            "properties": {
              "kind": {
                "enum": ["asteroid_belt", "kuiper_belt", "oort_cloud"]
              }
            }
          },
          "then": {
            "required": ["parent_relation"],
            "properties": { "parent_relation": { "const": "orbits" } },
            "not": {
              "anyOf": [
                { "required": ["astronomy_object_id"] },
                { "required": ["children"] }
              ]
            }
          }
        },
        {
          "if": {
            "required": ["kind"],
            "properties": { "kind": { "const": "locale" } }
          },
          "then": {
            "required": ["parent_relation"],
            "properties": { "parent_relation": { "const": "located_on" } },
            "not": {
              "anyOf": [
                { "required": ["astronomy_object_id"] },
                { "required": ["children"] }
              ]
            }
          }
        }
      ],
      "unevaluatedProperties": false
    },
    "sol_star": {
      "allOf": [
        { "$ref": "#/$defs/baseline_location" },
        {
          "required": ["id", "name", "kind", "parent_relation"],
          "properties": {
            "id": { "const": "location:sol" },
            "name": { "const": "Sol" },
            "kind": { "const": "star" },
            "parent_relation": { "const": "member_of_system" }
          }
        }
      ]
    },
    "solar_orbital_body": {
      "allOf": [
        { "$ref": "#/$defs/baseline_location" },
        {
          "required": ["kind", "parent_relation"],
          "properties": {
            "kind": {
              "enum": [
                "planet",
                "dwarf_planet",
                "asteroid_belt",
                "kuiper_belt",
                "oort_cloud"
              ]
            },
            "parent_relation": { "const": "orbits" }
          }
        }
      ]
    },
    "planetary_child": {
      "oneOf": [
        {
          "allOf": [
            { "$ref": "#/$defs/baseline_location" },
            {
              "required": ["kind", "parent_relation"],
              "properties": {
                "kind": { "const": "moon" },
                "parent_relation": { "const": "orbits" }
              }
            }
          ]
        },
        { "$ref": "#/$defs/surface_locale" }
      ]
    },
    "surface_locale": {
      "allOf": [
        { "$ref": "#/$defs/baseline_location" },
        {
          "required": ["kind", "parent_relation"],
          "properties": {
            "kind": { "const": "locale" },
            "parent_relation": { "const": "located_on" }
          }
        }
      ]
    },
    "zero_state_solar_system": {
      "allOf": [
        { "$ref": "#/$defs/baseline_location" },
        {
          "required": ["id", "name", "kind", "astronomy_object_id", "children"],
          "properties": {
            "id": { "const": "location:solar-system" },
            "name": { "const": "Solar System" },
            "kind": { "const": "star_system" },
            "astronomy_object_id": { "const": "sol" },
            "children": {
              "type": "array",
              "minItems": 1,
              "maxItems": 1,
              "items": { "$ref": "#/$defs/sol_star" }
            }
          }
        }
      ]
    },
    "location": {
      "type": "object",
      "required": ["id", "name", "kind"],
      "dependentRequired": {
        "initial_destination_location_id": ["course_change"],
        "course_change": ["initial_destination_location_id"]
      },
      "properties": {
        "id": { "$ref": "#/$defs/location_id" },
        "first_mentioned": {
          "$ref": "#/$defs/chapter",
          "description": "Chapter introductions only (ADR-0032): the chapter of this entity's first mention, copied from its promoted candidate's first mention. Its story date is that chapter's header date. It must be earlier than the introducing chapter. Zero-state entities never carry it."
        },
        "name": { "type": "string", "minLength": 1 },
        "aliases": {
          "type": "array",
          "items": { "type": "string", "minLength": 1 },
          "uniqueItems": true
        },
        "kind": { "$ref": "#/$defs/location_kind" },
        "description": { "$ref": "#/$defs/description" },
        "state": { "$ref": "#/$defs/state" },
        "body_class": { "$ref": "#/$defs/body_class" },
        "color": { "$ref": "#/$defs/survey_color" },
        "visual_description": { "$ref": "#/$defs/visual_description" },
        "surface_gravity_g": { "$ref": "#/$defs/surface_gravity_g" },
        "orbital_order": { "$ref": "#/$defs/orbital_order" },
        "map_status": { "$ref": "#/$defs/unmapped_map_status" },
        "parent_location_id": { "$ref": "#/$defs/location_id" },
        "parent_relation": { "$ref": "#/$defs/parent_relation" },
        "astronomy_object_id": { "$ref": "#/$defs/astronomy_object_id" },
        "origin_location_id": { "$ref": "#/$defs/location_id" },
        "destination_location_id": { "$ref": "#/$defs/location_id" },
        "initial_destination_location_id": {
          "$ref": "#/$defs/location_id",
          "description": "Transit introductions only (ADR-0040, amending ADR-0037): the destination the journey set out for before turning, in this same departure chapter, toward destination_location_id. Requires course_change."
        },
        "course_change": {
          "$ref": "#/$defs/course_change",
          "description": "With initial_destination_location_id only: the departure-chapter turn. Update metadata semantics; not a location property."
        }
      },
      "allOf": [
        {
          "if": { "required": ["orbital_order"] },
          "then": {
            "required": ["parent_relation"],
            "properties": { "parent_relation": { "const": "orbits" } }
          }
        },
        {
          "if": { "required": ["parent_location_id"] },
          "then": { "required": ["parent_relation"] }
        },
        {
          "if": { "required": ["parent_relation"] },
          "then": { "required": ["parent_location_id"] }
        },
        {
          "if": { "required": ["map_status"] },
          "then": { "not": { "required": ["astronomy_object_id"] } }
        },
        {
          "if": {
            "required": ["kind"],
            "properties": { "kind": { "const": "star_system" } }
          },
          "then": {
            "not": {
              "anyOf": [
                { "required": ["parent_location_id"] },
                { "required": ["parent_relation"] },
                { "required": ["origin_location_id"] },
                { "required": ["initial_destination_location_id"] },
                { "required": ["course_change"] },
                { "required": ["destination_location_id"] }
              ]
            },
            "if": { "required": ["map_status"] },
            "then": { "not": { "required": ["astronomy_object_id"] } },
            "else": { "required": ["astronomy_object_id"] }
          }
        },
        {
          "if": {
            "required": ["kind"],
            "properties": { "kind": { "const": "transit" } }
          },
          "then": {
            "required": [
              "map_status",
              "origin_location_id",
              "destination_location_id"
            ],
            "not": {
              "anyOf": [
                { "required": ["parent_location_id"] },
                { "required": ["parent_relation"] },
                { "required": ["astronomy_object_id"] }
              ]
            }
          }
        },
        {
          "if": {
            "required": ["kind"],
            "properties": {
              "kind": {
                "not": { "enum": ["star_system", "transit"] }
              }
            }
          },
          "then": {
            "anyOf": [
              { "required": ["map_status"] },
              { "required": ["parent_location_id", "parent_relation"] }
            ],
            "not": {
              "anyOf": [
                { "required": ["astronomy_object_id"] },
                { "required": ["origin_location_id"] },
                { "required": ["initial_destination_location_id"] },
                { "required": ["course_change"] },
                { "required": ["destination_location_id"] }
              ]
            }
          }
        },
        {
          "if": {
            "required": ["kind"],
            "properties": {
              "kind": {
                "not": {
                  "enum": ["planet", "dwarf_planet", "moon"]
                }
              }
            }
          },
          "then": {
            "not": {
              "anyOf": [
                { "required": ["body_class"] },
                { "required": ["color"] },
                { "required": ["visual_description"] },
                { "required": ["surface_gravity_g"] }
              ]
            }
          }
        }
      ],
      "additionalProperties": false
    },
    "location_update": {
      "type": "object",
      "required": ["entity_id"],
      "properties": {
        "entity_id": { "$ref": "#/$defs/location_id" },
        "name": { "type": "string", "minLength": 1 },
        "aliases": {
          "type": ["array", "null"],
          "items": { "type": "string", "minLength": 1 },
          "uniqueItems": true
        },
        "kind": { "$ref": "#/$defs/location_kind" },
        "description": {
          "anyOf": [{ "$ref": "#/$defs/description" }, { "type": "null" }]
        },
        "state": {
          "anyOf": [{ "$ref": "#/$defs/state" }, { "type": "null" }]
        },
        "body_class": {
          "anyOf": [{ "$ref": "#/$defs/body_class" }, { "type": "null" }]
        },
        "color": {
          "anyOf": [{ "$ref": "#/$defs/survey_color" }, { "type": "null" }]
        },
        "visual_description": {
          "anyOf": [
            { "$ref": "#/$defs/visual_description" },
            { "type": "null" }
          ]
        },
        "surface_gravity_g": {
          "anyOf": [{ "$ref": "#/$defs/surface_gravity_g" }, { "type": "null" }]
        },
        "orbital_order": {
          "anyOf": [{ "$ref": "#/$defs/orbital_order" }, { "type": "null" }]
        },
        "map_status": {
          "anyOf": [
            { "$ref": "#/$defs/unmapped_map_status" },
            { "type": "null" }
          ]
        },
        "parent_location_id": {
          "anyOf": [{ "$ref": "#/$defs/location_id" }, { "type": "null" }]
        },
        "parent_relation": {
          "anyOf": [{ "$ref": "#/$defs/parent_relation" }, { "type": "null" }]
        },
        "astronomy_object_id": {
          "anyOf": [
            { "$ref": "#/$defs/astronomy_object_id" },
            { "type": "null" }
          ]
        },
        "origin_location_id": {
          "anyOf": [{ "$ref": "#/$defs/location_id" }, { "type": "null" }]
        },
        "destination_location_id": {
          "anyOf": [{ "$ref": "#/$defs/location_id" }, { "type": "null" }]
        },
        "course_change": { "$ref": "#/$defs/course_change" }
      },
      "dependentRequired": { "course_change": ["destination_location_id"] },
      "anyOf": [
        { "required": ["name"] },
        { "required": ["aliases"] },
        { "required": ["kind"] },
        { "required": ["description"] },
        { "required": ["state"] },
        { "required": ["body_class"] },
        { "required": ["color"] },
        { "required": ["visual_description"] },
        { "required": ["surface_gravity_g"] },
        { "required": ["orbital_order"] },
        { "required": ["map_status"] },
        { "required": ["parent_location_id"] },
        { "required": ["parent_relation"] },
        { "required": ["astronomy_object_id"] },
        { "required": ["origin_location_id"] },
        { "required": ["destination_location_id"] }
      ],
      "additionalProperties": false
    },
    "non_location_introduced_entity": {
      "oneOf": [
        { "$ref": "#/$defs/character" },
        { "$ref": "#/$defs/species" },
        { "$ref": "#/$defs/technology" },
        { "$ref": "#/$defs/organization" },
        { "$ref": "#/$defs/vessel" },
        { "$ref": "#/$defs/event" }
      ]
    },
    "introduced_entity": {
      "oneOf": [
        { "$ref": "#/$defs/non_location_introduced_entity" },
        { "$ref": "#/$defs/location" }
      ]
    },
    "zero_state_source": {
      "type": "object",
      "required": ["locations", "entities"],
      "properties": {
        "locations": { "$ref": "#/$defs/zero_state_solar_system" },
        "entities": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/non_location_introduced_entity",
            "properties": { "first_mentioned": false }
          }
        }
      },
      "additionalProperties": false
    },
    "entity_update": {
      "oneOf": [
        { "$ref": "#/$defs/character_update" },
        { "$ref": "#/$defs/species_update" },
        { "$ref": "#/$defs/technology_update" },
        { "$ref": "#/$defs/organization_update" },
        { "$ref": "#/$defs/vessel_update" },
        { "$ref": "#/$defs/event_update" },
        { "$ref": "#/$defs/location_update" }
      ]
    },
    "chapter_source": {
      "type": "object",
      "required": ["chapter", "title", "summary", "date", "location_id"],
      "properties": {
        "chapter": { "$ref": "#/$defs/chapter" },
        "title": { "type": "string", "minLength": 1 },
        "summary": { "$ref": "#/$defs/description" },
        "date": { "$ref": "#/$defs/date" },
        "location_id": { "$ref": "#/$defs/location_id" },
        "picture_id": { "$ref": "#/$defs/asset_id" },
        "introducing": {
          "type": "array",
          "minItems": 1,
          "items": { "$ref": "#/$defs/introduced_entity" }
        },
        "appearances": {
          "type": "array",
          "minItems": 1,
          "items": { "$ref": "#/$defs/appearance" },
          "contains": {
            "type": "object",
            "required": ["role"],
            "properties": { "role": { "const": "lead" } }
          },
          "minContains": 1
        },
        "updates": {
          "type": "array",
          "minItems": 1,
          "items": { "$ref": "#/$defs/entity_update" }
        },
        "mentions": {
          "type": "array",
          "minItems": 1,
          "uniqueItems": true,
          "items": { "$ref": "#/$defs/mention_target_id" }
        }
      },
      "additionalProperties": false
    },
    "books_source": {
      "type": "object",
      "required": ["books"],
      "properties": {
        "books": {
          "type": "object",
          "patternProperties": {
            "^[1-9][0-9]*$": {
              "type": "object",
              "required": ["title"],
              "properties": {
                "title": { "type": "string", "minLength": 1 }
              },
              "additionalProperties": false
            }
          },
          "additionalProperties": false
        }
      },
      "additionalProperties": false
    },
    "assets_source": {
      "type": "object",
      "required": ["assets"],
      "properties": {
        "assets": {
          "type": "array",
          "items": { "$ref": "#/$defs/asset" }
        }
      },
      "additionalProperties": false
    },
    "chapter_manifest": {
      "type": "object",
      "required": ["chapters"],
      "properties": {
        "chapters": {
          "type": "array",
          "items": {
            "type": "object",
            "required": ["chapter", "path"],
            "properties": {
              "chapter": { "$ref": "#/$defs/chapter" },
              "path": {
                "type": "string",
                "pattern": "^chapters/[1-9][0-9]*/[1-9][0-9]*\\.json$"
              }
            },
            "additionalProperties": false
          }
        }
      },
      "additionalProperties": false
    },
    "narrative_activity_reason": {
      "enum": [
        "introduction",
        "update",
        "appearance",
        "appearance_location",
        "chapter_location",
        "event",
        "event_participant",
        "event_location",
        "mention",
        "mapped_system_ancestry"
      ]
    },
    "narrative_activity": {
      "type": "object",
      "required": ["entity_id", "source_chapter", "effective_date", "reasons"],
      "properties": {
        "entity_id": { "$ref": "#/$defs/mention_target_id" },
        "source_chapter": { "$ref": "#/$defs/chapter" },
        "effective_date": {
          "anyOf": [{ "$ref": "#/$defs/date" }, { "type": "null" }]
        },
        "reasons": {
          "type": "array",
          "minItems": 1,
          "uniqueItems": true,
          "items": { "$ref": "#/$defs/narrative_activity_reason" }
        }
      },
      "additionalProperties": false
    },
    "narrative_world": {
      "type": "object",
      "required": ["entities", "view", "activity"],
      "properties": {
        "entities": { "type": "array", "items": { "type": "object" } },
        "view": {
          "type": "object",
          "required": ["chapter", "display_date"],
          "properties": {
            "chapter": {
              "anyOf": [{ "$ref": "#/$defs/chapter" }, { "type": "null" }]
            },
            "display_date": {
              "anyOf": [{ "$ref": "#/$defs/date" }, { "type": "null" }]
            }
          },
          "additionalProperties": false
        },
        "activity": {
          "type": "array",
          "items": { "$ref": "#/$defs/narrative_activity" }
        }
      },
      "additionalProperties": false
    }
  }
}
```

Record schemas must import these shared definitions from the published schema. They
must not duplicate, loosen, or replace the shared scalar semantics.

## `date`

### Meaning

`date` represents a Gregorian calendar range in the story universe: a year, a
month, or one day. It does not encode a clock time, timezone, duration, or an
assertion that imprecise facts occurred at the start of their range. Its optional
ordering suffix is metadata and never appears in the user interface.

### Canonical encoding

The JSON value is always a string in one of these forms:

| Form           | Meaning                                    | Valid examples |
| -------------- | ------------------------------------------ | -------------- |
| `"YYYY"`       | A year is known.                           | `"2165"`       |
| `"YYYY-MM"`    | A Gregorian month is known.                | `"2165-08"`    |
| `"YYYY-MM-DD"` | A Gregorian day is known.                  | `"2165-08-17"` |
| suffix `.d+`   | Optional ordering suffix at any precision. | `"2165-08.1"`  |

`YYYY` is exactly four positive decimal digits. Month and day are zero-padded
Gregorian components, including leap-year validity. A suffix is a non-negative
base-10 integer with no leading zero except `0`; omitted and `.0` have the same
ordering value. JSON numbers and malformed or impossible calendar values are invalid.

### Ordering rules

Non-overlapping calendar ranges order chronologically. Identical calendar portions
compare effective suffixes. Overlapping unequal-precision chapter-authored facts use
canonical chapter order; display-date eligibility instead uses calendar containment
and never invents a chapter. Reader formatting is `2165`, `August 2165`, or
`17 August 2165`; suffixes remain hidden.

The resulting comparison is a partial order, not a total chronology. A consumer
that needs a deterministic display order must use an explicit record-specific
tie-breaker and must not present that tie-breaker as story chronology.

## `chapter`

### Meaning

`chapter` identifies a visible position in the book series. Both components are
mandatory and visible to readers. The first chapter of the first book is
`"1.1"`.

### Canonical encoding

The JSON value is always the string `"<book>.<chapter>"`:

- `book` is a positive base-10 integer with no leading zero.
- `chapter` is a positive base-10 integer with no leading zero.
- The separator is exactly one period (`.`).

Consequently, `"1.1"` and `"12.34"` are valid; `"01.01"`, `"0.1"`,
`"1.0"`, `"1"`, `"1.1.1"`, and `1.1` (a JSON number) are invalid.

For series reading order, compare the two numeric components in order: book
first, then chapter. Thus `"1.10"` follows `"1.9"`, and `"2.1"` follows all
chapters in book 1. String lexicographic comparison is invalid for this purpose.

## Story time and reader order

`date` represents story time. `chapter` represents the reader-visible chapter
reference and supports series reading order. They are independent dimensions:
chapters may be non-chronological, and a date must not be used as a spoiler
visibility key. Future revealed-claim and reader-progress schemas will use the
reader-order model explicitly while retaining `date` for in-universe chronology.

## Record-schema usage

A chapter source record uses these scalar references as part of its complete contract;
this compact fragment illustrates the shared references:

```json
{
  "type": "object",
  "required": ["chapter", "date"],
  "properties": {
    "chapter": {
      "$ref": "https://bobiverse.local/schema/narrative-data-model.json#/$defs/chapter"
    },
    "date": {
      "$ref": "https://bobiverse.local/schema/narrative-data-model.json#/$defs/date"
    }
  }
}
```

Future record definitions must state their stable identifier, required fields, allowed
references, and spoiler-visibility behavior. They must not duplicate or loosen the
scalar definitions above.

## Authority and generated-data boundary

There are exactly three sources of domain truth:

1. The astronomy source owns stellar and interstellar physical facts: system and
   component identity, coordinates, dimensions, colour, and measured render facts.
2. The zero-state source owns the reader-visible, pre-book Solar-System location tree.
   Its nested child order is a deliberately non-metric local rendering order; it must
   not contain coordinates, distances, sizes, colours, or other measured astronomy
   facts.
3. The chapter source owns book revelations: new entities, visible state changes to
   seeded or previously introduced entities, appearances, events, optional
   supplemental `mentions`, and chapter reveal order. Beginning with Chapter `1.14`,
   a mention is an exhaustive source-supported reference otherwise absent from typed
   chapter data, not a relationship or state assertion, except that a reference only
   in passing, or in a bare list, does not become a mention (ADR-0017).

The following are generated data and must never be edited manually: the stable entity
registry, an entity's state at a selected chapter, location child lists, character
last-known sightings, events-at-location lists, character event histories, and the
render-ready join of astronomy and narrative locations, and the narrative-activity
index. Deterministic generated caches or checkpoints are permitted only as rebuildable
optimizations.

## Supplemental mentions and narrative activity

`chapter_source.mentions`, when present, is a nonempty, duplicate-free array of stable
IDs. Its targets may be locations and the direct character, event, species, technology,
organization, and vessel entity forms; assets are not valid targets. Beginning with
Chapter `1.14`, an author includes every source-supported reference to a previously
visible target that is absent from all other typed direct narrative references in the
chapter, except a reference only in passing or in a bare list (ADR-0017).
Structural references include introduction and update targets, appearances,
chapter locations, event participants and locations, character species, `event_id`
on a `died` status event, and direct parents, species homeworlds, and location
parent/origin/destination fields. Explicit typed fields, not ID-shaped prose, define
this boundary. A target introduced in the same or a later chapter is invalid. A
mention does not assert presence,
participation, ownership, membership, location, use, relationship, or state.
Chapters `1.1` through `1.13` retain ADR-0008's accepted structural-redundancy
boundary and are not retroactively audited.

The generated world contains an `activity` array of `narrative_activity` records. Each
record has an `entity_id`, `source_chapter`, nullable `effective_date`, and one or more
sorted controlled `reasons`. The generator coalesces reasons only when entity, source
chapter, and effective date are identical; distinct effective dates remain separate
records. Its controlled reasons are `introduction`, `update`, `appearance`,
`appearance_location`, `chapter_location`, `event`, `event_participant`,
`event_location`, `mention`, and `mapped_system_ancestry`.

Non-event introductions and updates, appearances, default chapter locations,
supplemental mentions, and their mapped-system ancestry use the enclosing chapter
date. `mention` is the supplemental reference's only direct reason; a mentioned mapped
location also derives `mapped_system_ancestry`. A supplemental mention is also a dated fact
about its target: a non-event entity exists from the earliest such date read
(`entityEarliestDates`, `design-principles.md` §2.3); an event exists from its own
date. Event
introductions and updates use the event's own date when it is known; otherwise they
are dated as defined in `design-principles.md`. Event locations and
participants use that same effective event date. Every active narrative location also
activates its mapped narrative star-system ancestor, if one exists, without copying
astronomy identity or physical facts into the narrative record.

Consumers first apply the shared calendar-range eligibility rule, then compare two
dated activity facts by their narrative moments. Non-overlapping ranges use Gregorian order;
identical calendar portions use suffix then canonical chapter; overlapping
unequal-precision chapter facts use canonical chapter.
Undated records are dated as defined in `design-principles.md`. The generated activity array uses a deterministic topological
order that preserves every definite narrative-moment relation. Stable array placement
among undated, tied, or incomparable records is serialization order only and does not
assert story chronology. Activity is a read-only presentation index. It never changes
entity visibility, world state, relationships, coordinates, or the
eligible-appearance calculation for a character's **Last seen** location.

Static files are manually curated non-generated content. They live in an asset
registry with stable `asset:` IDs, safe static paths, required consumer roles, and
plain-text source notes. Assets do not establish additional domain truth or entity
state. Narrative `picture_id` assignments remain chapter-controlled and accept only
`illustration`; body surfaces, species presentation, and system markers use their own
role-restricted consumers.

## Reader progress and projection

The application keeps two optional global values:

- `furthestChapterRead`: a guarded progress value. Advancing it requires an explicit
  UX action so a reader cannot accidentally reveal later material. It is absent before
  the reader marks any chapter as read.
- `viewChapter`: the freely selected chapter from the chapter list. It may equal or
  precede `furthestChapterRead`, but it must never exceed it. It is absent before a
  chapter is selected.

Projection begins with the zero-state source. Before a reader selects a chapter, the
generated world is that complete snapshot alone; neither optional progress value is
required for that result. Every state-bearing property supplied by an introduction or
ordinary update has the effective story date of its enclosing chapter, unless a
non-event, non-location update supplies `effective_date` (ADR-0028); dated events
keep their own `date`. The hard and soft ceilings, and how views select state, are
defined in `design-principles.md`.

Raw zero-state, asset, book, and chapter records must first cross
`prepareNarrativeCorpus`. That boundary performs one complete structural and semantic
validation pass, clones and deeply freezes the accepted corpus, and privately indexes
canonical numeric chapter order, chapter lookup, immutable meaningful-date inputs,
and immutable chapter-detail source fields. Later mutation of raw authoring objects
cannot affect prepared projections.
The indexes are not generated narrative fields and must never be serialized into
`NarrativeWorld`.

The browser prepares its static corpus once at module initialization. One CLI
invocation prepares once and reuses the result for validation and optional generation.
The Draft 2020-12 Ajv registry and its named validators also live for that
module lifetime in development, tests, and the CLI; source-located CLI
diagnostics are emitted during the structural portion of preparation rather
than by a preliminary duplicate pass. Production browser builds skip Ajv
compilation because it requires `unsafe-eval`, which the public CSP does not
grant; `npm run build` already ran `narrative:validate` over the same corpus.

A reader-progress transition has one application-owned projection result: normalized
progress, meaningful dates, one generated world, its map join, selection eligibility,
and the optional chapter detail resolved against that same world. All reader-facing
surfaces commit that result together. Chapter detail is a typed immutable runtime
view, not a second world or generated snapshot. State that does not change the
Read through chapter, selected chapter, display date, or mode does not generate another
world.

Dated chapter-authored facts compare an ordering moment made from the effective story
date and source chapter. Non-overlapping Gregorian ranges order chronologically.
Identical calendar portions compare effective suffix, then canonical numeric chapter;
overlapping unequal-precision chapter facts use canonical chapter. State writes,
appearances, dated events, activity, sightings, and travel history use this same
fact-to-fact contract.

The chapter fallback does not apply to a requested display date. Eligibility is
date-only and follows the calendar-precision rule in `design-principles.md`.
Meaningful-date controls may retain ordering-distinct values with the same
reader-visible label.

An event uses its projected optional `date` for its in-universe occurrence. Story
`date` is never used to grant reader visibility.

## Zero-state and chapter-authored source records

### Source layout and book catalogue

The authored zero-state, asset, book, and chapter source has this canonical layout:

```text
data/narrative/baseline/zero-state.json
data/narrative/assets.json
data/narrative/books.json
data/narrative/chapters/<book>/<chapter>.json
data/presentation/species.json
generated/narrative/chapter-manifest.json
```

`baseline/zero-state.json` is the small, manually authored pre-book snapshot. Its
closed root object has exactly two required fields: `locations`, the nested Solar-System
root, and `entities`, an array of direct character, species, technology, organization,
vessel, and event records. A
child's position in a location parent's array supplies stable local rendering order.
The generator flattens that authoring form into parent links and derives runtime child
lists; the source does not author a second `sublocations` field or a second flat
location form. It validates against `zero_state_source`. Like every narrative source
file, it deliberately has no embedded `schema_version` field. It must not copy
astronomy measurements, assets, book/chapter metadata, or chapter-derived facts.

The complete zero-state record is one atomic initial registry. Its entity references
resolve against every nested location and every `entities` member regardless of array
order; `picture_id` continues to resolve through `assets.json`. A seeded entity is
visible before a chapter is selected, cannot be introduced again by a chapter, and may
be targeted by ordinary later chapter updates.

The nested `locations` root is fixed to `location:solar-system`, named `Solar System`,
with `kind: "star_system"` and `astronomy_object_id: "sol"`. It has exactly one child:
`location:sol`, named `Sol`, with `kind: "star"` and
`parent_relation: "member_of_system"`. No other nested zero-state location may carry
an `astronomy_object_id`.

Every nested zero-state location requires a canonical `location:` ID, a nonempty `name`, and
the shared closed `location_kind` vocabulary used by later chapter locations. The
Solar-System completeness check limits this actual seed to its agreed subset. A nested
location also requires `parent_relation`. Leaves omit `children`; when supplied,
`children` is nonempty. The nested location tree's permitted containment pairs are:

| Parent                           | Child                                                                  | Required `parent_relation` |
| -------------------------------- | ---------------------------------------------------------------------- | -------------------------- |
| `star_system`                    | `star`                                                                 | `member_of_system`         |
| `star`                           | `planet`, `dwarf_planet`, `asteroid_belt`, `kuiper_belt`, `oort_cloud` | `orbits`                   |
| `planet`, `dwarf_planet`         | `moon`                                                                 | `orbits`                   |
| `planet`, `dwarf_planet`, `moon` | `locale`                                                               | `located_on`               |

This zero-state Solar System seed keeps `star_system` → `star` with
`member_of_system`. Sol is a permanent, valid exception: the Sun stays a
separate star entity (`location:sol`). In chapter data, a single-star system
is one `star_system` location with no separate `star` entity, so planets,
dwarf planets and belts take `parent_relation` `orbits` on the system
directly (see the shared semantic parent table below).

The source preserves every authored child-array order. Among a parent's children whose
relation is `orbits`, that order asserts inner-to-outer order; it contains no distances
or other measured orbital facts. A planet or dwarf planet may have at most four moon
children. Non-orbital children, such as Las Vegas beneath Earth, retain their authored
order but have no orbital-order meaning.

Nested zero-state locations do not author a separate `orbital_order`; their child
array is the ordering authority. Chapter-introduced or updated locations may use the
flat non-metric ordering field defined below.

The Solar-System completeness check is separate from JSON Schema structure validation.
It requires Sol's child array to contain, in inner-to-outer order, exactly the eight
planet IDs from Mercury through Neptune, plus the asteroid belt between Mars and
Jupiter, then the Kuiper belt and Oort cloud after Neptune. It rejects a seeded
`dwarf_planet`, Kuiper-belt objects, duplicate IDs, or more than four moons under any
planet. The canonical zero state includes all moons when a planet has four or fewer
and otherwise selects the four satellites with the greatest numeric mean radius in
the reviewed JPL Solar System Dynamics physical-parameter table. Satellites without a
numeric JPL mean radius are outside that comparison. Selection uses size, while the
authored child array remains inner-to-outer by the reviewed JPL mean elements. The
source stores only identity and topology, never the measured values used to review the
selection.

The initial `entities` array contains exactly `species:human`, named `Human`, with
`homeworld_id: "location:earth"`. It does not contain Robert Johansson, Las Vegas, or
his death event; chapter 1.1 introduces those records while resolving Robert's
`species_id` to the seeded Human entity.

`assets.json` is the sole direct registry of reusable static picture files. It has an
unversioned root object with an `assets` array, which may be empty until the project
adds its first image:

```json
{
  "assets": []
}
```

Each entry requires an immutable `asset:` ID, a unique `path`, and a nonempty plain-text
`source` provenance or rights note. `path` is relative to `public`, begins with
`assets/`, and may use nested directories such as `assets/characters/bob.webp`. It is
not a URL: absolute paths, `.` or `..` path segments, query strings, and fragments are
invalid. The schema intentionally accepts any filename extension. A registered path
must name one existing regular file below `public/assets/`; the project does not create
that directory until it adds its first asset.

Asset registry metadata is maintained directly in `assets.json`, outside chapter
chronology. Its `path` and `source` may be corrected there, while the `id` remains
stable. A chapter-controlled entity `picture_id` references an asset ID, so assigning
or changing a visible image remains spoiler-safe narrative state. Multiple entities may
reference one asset ID, but no two asset IDs may register the same static path.
The chapter source record itself may also contain optional `picture_id`. It uses the
same registry and validation rules, does not make the chapter a narrative entity, and
is shown only when that exact chapter is eligible for Chapter-mode inspection.

`books.json` is the sole manually authored book catalogue. It uses a numeric-keyed
object: each key is the canonical positive book number and each value contains the
nonempty `title` and an optional positive integer `chapter_count`, the number of
chapters in the published book. The catalogue may be empty while the zero-state is
the only authored narrative source; once a chapter is added, its book key is required.
When `chapter_count` is present, no chapter of that book may have a higher number.
The extraction preflight uses it to place book boundaries: the first chapter of
book `b` (`b > 1`) follows chapter `chapter_count` of book `b - 1`
(`chapter-extraction.md`, §Candidate assembly and temporary corpus). A book may be
catalogued before any of its chapters is canonical.

A book split into parts while its chapter IDs run continuously (Book 4: `4.1`, `4.2`,
…) may also list optional `parts` (BOB-20261204-6ZZE3V). This is an ordered array of
`{ "number": N, "first_chapter": M }`, where `M` is a local chapter number. A part
runs from its `first_chapter` to the chapter before the next part's. Validation
requires part numbers and first chapters to increase strictly, and no part may start
past `chapter_count`. Parts are labels only. Reader-facing chapter numbers in a book with parts use
`<part>.<part-local chapter>` notation (BOB-20261206-C74S5X,
BOB-20261221-75X684): a read chapter `4.35` is shown as `2.1` in the chapter
selector and card stepper, and as "Book 4 · Chapter 2.1" where the book is
not already named nearby, with the heading taken from the stored title after
its continuous-number prefix is stripped. Internal chapter IDs stay
continuous (`4.35`). A chapter without a known part, and a book without parts, keep the usual
"Chapter 4.35" form. The Read-through chapter list may show parts and
part-local numbers for chapters the reader has not yet reached — as Maciej
put it, "the list of chapters is barely a spoiler" — but unread chapter
titles stay hidden. Everywhere else a later part is never shown before it is
read: locked timeline entries and unread chapter links keep the plain
chapter ID.

```json
{
  "books": {
    "1": { "title": "Book title", "chapter_count": 61 }
  }
}
```

Every chapter is a separate source JSON file. A chapter whose canonical reference is
`"1.1"` must be at `data/narrative/chapters/1/1.json` and contains the canonical
`"chapter": "1.1"` reference—not redundant `book` or `chapter_number` fields.

The generator scans these source files, validates the path/reference/book-catalogue
agreement, and emits the ordered chapter manifest. The manifest is generated and must
not be edited by hand. Its entries intentionally contain only the canonical chapter
reference and source path; it does not duplicate story dates or narrative metadata.

```json
{
  "chapters": [{ "chapter": "1.1", "path": "chapters/1/1.json" }]
}
```

The manifest is ordered by numeric `chapter` components, not JSON object order. The
static runtime resolves its bundled individual chapter source modules through this
manifest; it never relies on browser directory enumeration. Normal development, test,
and build paths generate `generated/narrative/chapter-manifest.json` before browser
consumption, and validation rejects a missing, stale, out-of-order, or
path-inconsistent copy with an actionable `npm run narrative:manifest` diagnostic.
The manifest is runtime routing metadata only; selected world projections are
deterministic in-memory/build output and are not committed snapshots.

Every chapter source record validates against the shared Draft 2020-12 schema contract.
It requires the canonical `chapter` reference, nonempty reader-visible `title`,
original plain-text `summary` (with optional inline entity links, below), story `date`,
and a default `location_id`. A summary is
a synopsis, not a dateline: it begins with narrative action, subject, or change rather
than repeating the structured date or mechanically leading with the default location.
Location wording remains appropriate when it is naturally needed to explain the
journey, arrival, survey, or other chapter action. The default location may resolve to
the zero state, an earlier chapter, or a location introduced in the same chapter. It
must never be an invented coordinate or an implicit unknown.
Optional `picture_id` references one registered curated asset. Unknown IDs and
non-asset IDs fail at the chapter source field; existing chapters need no assignment.

`introducing`, `appearances`, and `updates` are optional. An absent array means that
the chapter supplies none of that category; an authored array is always nonempty. When
`appearances` is present, it contains at least one `role: "lead"` entry. There is no
top-level `events` array: an event is introduced as an ordinary item or amended through
an ordinary update.

`introducing` is one ordered heterogeneous array. Each object is selected by its
type-prefixed ID and validates as a character, species, technology, organization,
vessel, event, or location. An entry
may reference a seeded entity or an earlier item in the same array, never a later item;
this makes references deterministic and forbids introduction cycles. A chapter may not
introduce an ID already supplied by the zero state or an earlier chapter.

```json
{
  "chapter": "1.2",
  "title": "A new base",
  "summary": "The crew reaches a newly established research base on Earth.",
  "date": "2133.77",
  "location_id": "location:earth",
  "picture_id": "asset:chapter-1-2",
  "introducing": [
    {
      "id": "location:earth-research-base",
      "kind": "locale",
      "name": "Research Base",
      "parent_location_id": "location:earth",
      "parent_relation": "located_on"
    },
    {
      "id": "event:arrival-at-base",
      "name": "Arrival at Base",
      "location_id": "location:earth-research-base",
      "participant_ids": ["character:alex"]
    }
  ],
  "updates": [
    {
      "entity_id": "character:alex",
      "current_state": "injured",
      "aliases": ["Alex"],
      "picture_id": null
    }
  ],
  "appearances": [
    {
      "character_id": "character:alex",
      "role": "lead",
      "location_id": "location:earth-research-base"
    }
  ]
}
```

Every introduced record must have a globally unique, type-prefixed ID and must produce
its complete minimum valid state at the end of its introducing chapter. A seeded entity
is present before chapter 1; a non-seeded entity is introduced exactly once and remains
part of reader-visible knowledge in every later view. Their state-bearing properties
contribute to temporal world state only when their effective story dates are at or
before the requested display date.

Any chapter introduction may carry the optional `first_mentioned` field (a `chapter`,
ADR-0032). It is written when a promotion introduces an entity that was first
recorded in the candidate-entity dataset (`data/candidates/candidate-entities.json`),
and it equals that candidate's first mention. It names an earlier chapter in the
corpus, strictly before the introducing chapter, and its story date is that chapter's
header `date`, with no override. Zero-state entities (the schema rejects it there)
and updates cannot carry it.
Revealing stays with the introducing chapter: the entity is invisible at any
read-through earlier than its introduction, whatever `first_mentioned` says. From the
introduction on, the first mention is a dated fact about the entity, so a non-event
entity exists from that date (`design-principles.md` §2.3, rule (a)); for an event,
which exists from its own date, it only gives the card line. The card shows "First
mentioned in Chapter X" as a chapter link; the earlier chapter's own record and card
are unchanged. `narrative:validate` checks that every introduction carrying
`first_mentioned` matches exactly one promoted candidate.

### Updates

`updates` is deliberately human-readable rather than a generic patch language. An
update object has `entity_id` plus one or more ordinary properties of that entity:

- A chapter has at most one update object for a given entity.
- A character, species, technology, organization or vessel update may carry an
  optional `effective_date` (ADR-0028). It is not an entity property: it places
  every property in that update at that story date instead of the chapter's date. It
  must be on or before the chapter's own `date` (definitively eligible at it).
  Revealing stays with the chapter: the update is invisible at any read-through
  earlier than its chapter, whatever its date. It may be earlier than the date of
  the chapter that introduced the entity: entities show from their earliest known
  story date (`design-principles.md` rule (a)). An update must still supply at
  least one ordinary property.
- A character, organization or vessel update with an `effective_date` earlier than
  the chapter's `date` may carry `"supersedes": true`. Like `effective_date`, it is
  not an entity property and never affects projection: it tells the
  sentence-preservation check in `narrative:validate` that the update's
  `current_state` replaces, rather than keeps, an earlier-read state of the same
  date. The check rejects it on any other update.
- An omitted property is unchanged.
- A supplied scalar or object replaces its prior value.
- A supplied list replaces the complete prior list.
- `null` clears the prior value. It does not mean “unknown”; a field that supports
  unknown must define an explicit type-specific value.
- Semantic validation resolves `entity_id`, verifies that the entity was seeded or was
  introduced by an earlier chapter (never the current chapter), and permits only
  properties defined by that entity type's schema.

Unless an entity schema explicitly records an exception, this is the default update
policy for every introduced narrative entity: its `id` is immutable, every other
schema-defined field may be supplied by a later chapter update, and an optional field
may be cleared with `null`.

### Appearances and events

An appearance records `character_id`, `role`, and an optional location override. An
appearance array, when present, requires at least one `lead`; multiple `lead` entries
support a moot. If its location is absent, the appearance
inherits the chapter's `location_id`. If neither is available, it must reference an
explicit unmapped location entity rather than inventing or silently omitting a place.

An appearance may carry an optional `route` (ADR-0037) describing a non-direct leg
that arrives there, with qualitative tokens and mapped location IDs only, never
coordinates: `shape: "arc"` with `bow` (`slight` or `wide`) and exactly one of
`bow_away_from_location_id` or `bow_toward_location_id`; `shape: "via"` with an
ordered, unique `via_location_ids`; or `transit_location_id` alone, which ends a
transit journey whose course changed. Every reference must be an available,
non-transit location in a mapped system other than the arrival's at the arrival
chapter's moment; a journey's end must arrive in its destination system from a
mapped origin. Route references are not mention targets and add no activity. The
derived curve is schematic and presentation only.

An appearance may also carry `notable_journey: true` (PDM-33): the leg that
arrives at that appearance is a hand-picked notable journey. The Bob exploration
map layer, which otherwise draws only each star system's first Bob arrival, then
draws that leg as well, straight or with its ADR-0037 `route`. The flag is only
`true` (omit it otherwise); the appearance's location must lie in a mapped system
at that chapter's moment. It is a presentation hint for journeys of Bobs, gated by
both ceilings like every other leg, and adds no activity or mention.

A character's earliest (introducing) appearance may carry `origin_location_id`:
the location the chapter says they set out from to reach the appearance's
location, for a character who first appears on arrival (for example a Bob
cloned elsewhere who is first seen at his new system). The travel history then
starts with one leg from the origin's mapped system to the appearance's system,
arriving at that appearance. No earlier stop or chapter is invented: the leg
has no departure chapter, and like any leg it exists only once its arrival is
within both ceilings. `narrative:validate` checks that the ID is an available
location, that it differs from the appearance's location, that it is on the
character's earliest appearance only, and that both ends lie in different
mapped star systems at that chapter's moment. It adds no activity or mention.

An appearance that is the arrival of a travel leg may carry an optional
`journey_timing` object (ADR-0045) with explicit timing stated in the text:
`departure_date` and `departure_precision`, `arrival_date` and
`arrival_precision`, `duration` (`value` plus `unit`: `days`, `months` or
`years`) with `duration_precision` (`exact` or `approximate`) and
`duration_frame` (`calendar` or `ship`), `cruise_speed_c`, `drive_generation`,
`source_chapter`, a paraphrased `note`, and `timing_method`, which is always
`explicit`. Derived timing is computed at build time, never stored. See
[the extraction contract](chapter-extraction.md) §Playback animation fields
(ADR-0045).

An event is a first-class `event:` entity introduced in a chapter. Its complete
contract is defined below. The enclosing chapter supplies its reveal chapter, so the
event does not repeat that value.

## Entity and location schemas

Each entity type has a dedicated schema. The ratified contracts below cover characters,
species, technologies, organizations, vessels, events, assets, and locations;
later entity types must add their own contract before records of that type are authored.

| Record                                                      | Required initial contract                                                    | Derived rather than authored                                                            |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `character`                                                 | `id`, `name`, and the optional fields in the ratified character contract     | last-known sighting; event history                                                      |
| `star_system`                                               | `id`, `kind: "star_system"`, name, and `astronomy_object_id` when mapped     | astronomical components and render facts; sublocations; last-known sightings and events |
| `planet`, `dwarf_planet`, `moon`, `locale`, `megastructure` | `id`, `kind`, name, and parent where non-root                                | sublocations; last-known sightings and events                                           |
| `species`                                                   | `id`, `name`, and the optional fields in the ratified species contract       | members and other reverse links                                                         |
| `technology`                                                | `id`, `name`, and optional original plain-text `description`                 | no relationships, ownership, physical, or rendering facts                               |
| `organization`                                              | `id`, `name`, optional original plain-text `description` and `current_state` | no membership, ownership, location, or asset facts                                      |
| `vessel`                                                    | `id`, `name`, optional original plain-text `description` and `current_state` | no separate instance/design layer, ownership, physical, or rendering facts              |
| `event`                                                     | `id`, `name`, and the optional fields in the ratified event contract         | location event list; participant event histories                                        |
| `asset`                                                     | `id`, path, and source                                                       | no visible assignment; assignments are entity values                                    |

Every present or future `description` and `state` field uses the shared schema types:
an optional, nonempty plain string. `description` is an original reader-visible,
entity-centered encyclopedia summary, never copied book text or Markdown. General
capabilities use entity-centered language such as “It can” or “It is used to”; a
named-character relationship appears only when it is defining or a source-supported
assessment must be attributed. `state` is reader-visible free text with no global
controlled vocabulary. Every `current_state` is one or two concise sentences about
only the condition as of its effective date, never identity prose, history, a chapter synopsis,
or an accumulated adventure log. A description omits clauses and sentences that only
announce unrevealed, unknown, unexplained, unavailable, unspecified, or otherwise
missing knowledge; those gaps remain in extraction evidence and review artifacts.
Both may be changed or cleared under the ordinary per-entity update rules unless a
record type explicitly says otherwise.

### Inline entity links

Prose may link to other entities inline (ADR-0029). A link is `[[kind:slug]]`, which
displays the target's name, or `[[kind:slug|label]]`, which displays `label`. The
target is an entity ID, verbatim, of a kind that `mentions` accepts: `character`,
`species`, `technology`, `organization`, `vessel`, `event`, or `location`. Asset and
astronomy IDs cannot be linked. Inside the brackets there is no whitespace around
the target or `|`, at most one `|`, and no line break; a label is nonempty, has no
leading or trailing whitespace, and contains none of `[`, `]`, `|`, or `\`. Outside
links, `\[[`, `\]]`, and `\\` write a literal `[[`, `]]`, and `\` (doubled again in
JSON source); a `\` before any other character is an error. Lone `[`, `]`, and `|`
are ordinary text.

| Links allowed                                                                        | Links and escapes rejected                                            |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `description`: character, species, technology, organization, vessel, event, location | every other string, including `name`, `aliases`, chapter `title`      |
| `state`: location; `current_state`: character, organization, vessel                  | survey `visual_description` and `color`, asset `source`, book `title` |
| chapter `summary`                                                                    | the `reason` of a sentence-preservation exception                     |

The rules apply to introductions, updates, and zero-state records alike. A target
must be seeded in the zero state or introduced by the write's own chapter or an
earlier one in reading order; `effective_date` does not change the write's chapter.
Zero-state prose may link only zero-state entities, and a record may not link to
itself. A link is prose, not structure: it adds no narrative activity and neither
satisfies nor makes redundant a supplemental mention.

The inspector renders a link whose target the current view projects as an inline
button that opens the target. A link to a target the view does not project (for
example in Date mode before the target's date) is plain text with no hint. A bare
`[[id]]` then shows the target's name as of the write's chapter. Sentence
preservation compares display text, so adding or removing link markup around
unchanged words is not a violation.

### Zero-state nested Solar-System locations

The recursive `baseline_location` and `zero_state_solar_system` definitions form the
`locations` branch of `baseline/zero-state.json`. They are intentionally stricter than
later chapter-introduced locations: this branch is one known Solar System, while later
chapter location schemas remain able to represent fictional systems, megastructures,
transit roots, and explicitly unmapped locations. The generator derives
`parent_location_id` for every nested zero-state child; it does not persist or ask
authors to duplicate that link.

### Chapter-introduced locations

All chapter locations use the same shared `location_kind` vocabulary as the zero state:
`star_system`, `star`, `planet`, `dwarf_planet`, `moon`, `asteroid_belt`,
`kuiper_belt`, `oort_cloud`, `locale`, `megastructure`, and `transit`. Each requires
an `id`, `name`, and `kind`; optional `description` and `state` use the shared plain
text types.

`megastructure` is reserved for engineered structures exceptional in physical scale.
An ordinary durable station or base uses `locale`. A station or base that orbits is
still a `locale`, with `parent_relation: "orbits"` under a `star_system`, `star`,
`planet`, `dwarf_planet` or `moon` (ADR-0041); it must not carry `orbital_order`.
A locale on the inner surface of a `megastructure` uses `located_on`; one contained
inside it uses `contained_in`.
An incidental, unnamed, or short-lived place is omitted rather than promoted solely
to supply a chapter or appearance location. Authors use the most specific supported reader-visible location;
when a finer locale is unavailable or intentionally omitted, they climb the
established hierarchy to its nearest supported reader-visible parent. They never
invent a placeholder or containment relationship.

`map_status` is omitted for a mapped location and set only to `"unmapped"` when no map
placement is known. A mapped `star_system` is a root and requires an
`astronomy_object_id`; no other location carries that direct reference, because its
mapping context is inherited from its system ancestor. An unmapped location has no
astronomy reference. It may be a root or a child, but every descendant below an
unmapped location must explicitly be `"unmapped"` as well.

At the latest accumulated narrative state, an unmapped `star_system` must not exactly
and uniquely match a runtime-catalogue system by its name, ID slug, or supported
catalogue designations, or any of its `aliases` (BOB-20261204-47E4RX). Documented exceptions belong in the reasoned unmapped-star
allowlist; validation rejects allowlist entries that are mapped, missing, or no longer a
`star_system`.

Every non-root location requires both `parent_location_id` and `parent_relation`.
Roots are `star_system`, `transit`, and explicitly unmapped locations. The shared
semantic parent table is:

| Parent kind                                                                    | Child kind                                                             | Required `parent_relation` |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------- | -------------------------- |
| `star_system`                                                                  | `star`                                                                 | `member_of_system`         |
| `star_system`                                                                  | `planet`, `dwarf_planet`, `asteroid_belt`, `kuiper_belt`, `oort_cloud` | `orbits`                   |
| `star_system`                                                                  | `megastructure`                                                        | `orbits` or `located_on`   |
| `star_system`                                                                  | `locale`                                                               | `orbits`                   |
| `star`                                                                         | `planet`, `dwarf_planet`, `asteroid_belt`, `kuiper_belt`, `oort_cloud` | `orbits`                   |
| `star`                                                                         | `megastructure`                                                        | `orbits` or `located_on`   |
| `star`                                                                         | `locale`                                                               | `orbits`                   |
| `planet`, `dwarf_planet`                                                       | `moon`                                                                 | `orbits`                   |
| `planet`, `dwarf_planet`, `moon`, `asteroid_belt`, `kuiper_belt`, `oort_cloud` | `megastructure`                                                        | `orbits` or `located_on`   |
| `planet`, `dwarf_planet`, `moon`                                               | `locale`                                                               | `located_on` or `orbits`   |
| `megastructure`                                                                | `locale`                                                               | `contained_in` or `located_on` |
| `megastructure`                                                                | `megastructure`                                                        | `contained_in`             |
| `locale`                                                                       | `locale`                                                               | `contained_in`             |

A single-star system is one location entity: the `star_system`. It has no
separate `star` entity. Planets, dwarf planets, and belts take
`parent_relation` `orbits` on the system directly. Separate `star` entities
exist only in multi-star systems, as `member_of_system` children of the
system. Sol is a permanent, valid exception: the Sun stays a separate star
entity (`location:sol`) in the Solar System, which the schema and validator
require.

Every effective location with `parent_relation: "orbits"`, except a `locale`
(ADR-0041), has an integer ordering key from `1` through `9007199254740991`.
An orbiting locale must not carry `orbital_order` and does not take part in the
inner-to-outer sibling sequence; its place in `child_ids` follows the same
non-orbital rule as a `located_on` or `contained_in` child (introduction or
authored order, with no orbital-order meaning). Nested zero-state child arrays
assign implicit keys `1024`, `2048`, and so on. A flat introduction or update of
a non-locale orbital child may carry the optional `orbital_order` field.
Explicit and implicit effective sibling values share one numeric order and must be
unique. Introduction or reparenting omission appends after the effective maximum in
`1024` increments. The maximum of an empty effective sibling set is `0`, so the first
omitted child receives `1024`; stable location ID orders several omissions at the
same narrative moment at successive increments. Ordinary update omission retains the
current key. An update may replace the value with any unused positive safe integer to
insert or move a body; if no integer gap remains, the same authored change explicitly
renumbers affected siblings. Moving away from `orbits` removes the effective key.
An authored nullable update may clear `orbital_order` only in the same effective
write that leaves `orbits`; null while the effective relation remains `orbits` is
invalid.
Non-integer, non-positive, unsafe, overflowing, and duplicate values fail source-aware
semantic validation. Projection derives each parent's ordered `child_ids` by
ascending effective key.
`orbital_order` is neither distance nor a measured astronomy fact and is not rendered
as a number.

`transit` is always an unmapped root. It requires `origin_location_id` and
`destination_location_id`, each resolving to a distinct non-transit location; it has
neither a containment parent nor an astronomy reference. A `location_update` of a
transit location may mark a new `destination_location_id` as a mid-flight course
change with `course_change: { "turn": "early" | "midway" | "late" }` (ADR-0037). It
requires the destination field, must name a destination different from the current
one, is allowed at most once per journey, and is never allowed on another kind. It
takes effect at the chapter's date and is update metadata, not a location property.
A journey that turns in its departure chapter (ADR-0040) records the turn on the
transit introduction itself: `destination_location_id` is the new heading,
`initial_destination_location_id` the destination it set out for, and
`course_change` the turn token. Each requires the other, both are allowed only on a
transit, and the initial destination must differ from the origin and the new
destination. This is the journey's one course change. Both fields are journey
metadata, not location properties, and they take effect with the introduction. The second validation layer
checks all table pairs (ADR-0041: the validator enforces the whole documented
parent table), parent-tree acyclicity, mapped-system ancestry, unmapped
propagation, and the final projected location after a location update. A
`location_update` permits every location property except `id`; after applying it, the
result must still satisfy these rules.

### Spoiler-projected location status

Every non-transit location may carry `colony_of`, a unique array of existing species
IDs, plus `possible_colony_target` and `prominent` booleans. `colony_of` records a
durable settlement or operated installation, never a visit, vessel, survey, or
appearance. A target may require domes, sealed habitats, or terraforming. Updates
replace `colony_of` in full; `[]` clears it. Boolean `false` clears the corresponding
state, while omission preserves it. The effective state may not combine a nonempty
`colony_of` with `possible_colony_target: true`.

The reader-safe map derives status only from projected locations, their mapped-system
ancestry, and `species.homeworld_id`. For each species it keeps the highest role:
inhabited homeworld, prominent installation, colony, then abandoned homeworld.
Pairs sort by role then canonical species ID, show three with an exact `+N` overflow,
and keep target and neutral prominent-installation indicators outside that cap. This
does not create a derived system-context status list.

Beginning with Chapter `1.16`, every planet or dwarf planet described by a source
system survey is authored as a location even when it would otherwise fail ordinary
durable-location curation. Locations whose effective kind is `planet`,
`dwarf_planet`, or `moon` may author four optional spoiler-projected observations:

| Property             | Contract                                                             |
| -------------------- | -------------------------------------------------------------------- |
| `body_class`         | `rocky`, `icy`, `dwarf_planet`, `gas_giant`, or `ice_giant`          |
| `color`              | nonempty source-faithful free-form colour text                       |
| `visual_description` | nonempty visible-appearance text                                     |
| `surface_gravity_g`  | positive finite numeric surface gravity expressed in Earth gravities |

An update may replace or null-clear any of these fields, but eligibility is checked
against the complete effective location state after the update. A kind change to an
ineligible kind must null-clear every retained survey field in that same update;
those null-clears are valid, while leaving any survey field behind is not. Direct
Earth-gravity values retain source precision. A source value in metres per second squared is divided by
`9.80665` and rounded to no more significant digits than the source; the sealed
evidence retains the original value and unit and reconciliation records the
conversion. Qualitative gravity and every other supported measurement remain in
`description`.

One surveyed parent may have at most four direct moon children. Exact count-only
evidence creates `min(count, 4)` children, while “many moons” creates four. Selection
prefers named or distinctly described moons, then source-supported largest moons,
then source order. Anonymous children use `Moon 1` through `Moon 4` and stable
parent-derived suffixes `-moon-01` through `-moon-04`; the lowest collision-free
suffix is used after named or distinct children. Under ADR-0020, their authored order
is always the projected schematic inner-to-outer order. When no physical order is
supported, authoring may choose a deterministic invented order; it remains
non-metric presentation and does not assert measured distance or catalogue astronomy.
The parent description retains the complete count or qualifier. Later unlinked names
bind in source-mention order to the lowest anonymous ordinals without changing those
IDs. Survey eligibility and the four-child cap are evaluated on each complete
reader-visible story-time projection, not by mutating one reader-order state.
Same-chapter reparenting is therefore independent of update order, and a
non-chronological chapter is checked at its effective story date.

ADR-0021 defines one fingerprinted Chapter `1.19` exception for `several outer
Jovians`. It authors exactly three distinct anonymous `planet` locations with
`body_class: "gas_giant"` as the guaranteed lower bound, while the system description
retains `several`. Their stable presentation ordinals follow OE-2 in the ADR-0020
schematic sequence. They assert neither a complete count nor unsupported physical
properties, and this exception does not generalize qualitative counts elsewhere.

### Asset

An asset is a direct `assets.json` registry record using the shared `asset` schema. Its
required `id` is a stable `asset:` identifier; `path`, `role`, and `source` are required
direct metadata, not chapter updates. The closed role vocabulary is `illustration`,
`body_surface`, `species_icon`, and `system_marker_icon`. Every consumer checks the
role in both directions: every chapter/entity `picture_id` accepts only
`illustration`; implemented `surface_texture_id` consumers accept only
`body_surface`; species styles accept only `species_icon`; and system-marker consumers
accept only `system_marker_icon`. The registry contains no rendering dimensions or alt
text. Provenance may include a source URL as plain text, but runtime asset paths remain
safe local paths below `public/assets/`.

### Species presentation

`data/presentation/species.json` is a separately validated, unversioned authored
registry governed by `data/schema/species-presentation.schema.json`. It contains
unique stable styles with a label, registered `species_icon` asset ID, and exact
uppercase six-digit hexadecimal colour; unique assignments from canonical narrative
species IDs to styles; and one `default_style_id` that resolves to the explicit
Other / Unknown style. All six production styles are present even when the corpus has
no corresponding species entity, but assignments never predeclare species IDs.

Runtime resolution begins with the centralized reader-safe `NarrativeWorld`, then
joins only its visible species to explicit assignments or the configured default.
Consequently an authored style or icon cannot make a hidden species appear. The icon
is decorative in browser rows because the existing species name supplies accessible
identity, and colour is reinforced by a shape-distinct silhouette.

### Character

A character introduction uses the `character` schema above. Its only required fields
are a canonical `character:` ID and a nonempty reader-visible `name`.

| Field           | Type                                         | Meaning                                                                                                                                                                                  |
| --------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`            | `character_id`                               | Immutable stable identifier.                                                                                                                                                             |
| `name`          | nonempty string                              | Reader-visible display name.                                                                                                                                                             |
| `gender`        | optional nonempty string                     | Reader-visible free text; no global gender vocabulary is imposed.                                                                                                                        |
| `species_id`    | optional `species_id`                        | Reference to an introduced species entity.                                                                                                                                               |
| `parent_id`       | optional `character_id`                      | One source-supported direct parent; when the source names two, the one named first.                                                                                                      |
| `parent_source`   | optional `chapter` or `genealogy_supplement` | ADR-0039: where this record's `parent_id` comes from; only with `parent_id`; provenance, never projected.                                                                                |
| `other_parent_id` | optional `character_id`                      | ADR-0042: second biological parent when the source names two; only with `parent_id`; never on a replicant.                                                                               |
| `replicant_of`  | optional `character_id`                      | ADR-0035: the original this character is a replicant of; every Bob: `character:robert-johansson`.                                                                                        |
| `description`   | optional nonempty string                     | Who the character is: a stable identity blurb (about 300 characters as a guideline, not a hard limit). Optional inline `[[kind:slug]]` links are allowed. Distinct from `current_state`. |
| `current_state` | optional nonempty string                     | One or two concise sentences describing only the character's condition as of its date.                                                                                                   |
| `picture_id`    | optional `asset_id`                          | Chapter-controlled assignment of a manually curated image asset.                                                                                                                         |
| `aliases`       | optional array of unique nonempty strings    | Additional reader-visible names that become searchable only when introduced or updated.                                                                                                  |
| `birth_date`    | optional `date`                              | Known birth date at the available story-time precision.                                                                                                                                  |
| `birth_chapter` | optional `chapter`                           | Chapter that explicitly depicts or establishes the character's birth or cloning.                                                                                                         |
| `status_events` | optional nonempty array of status events     | Events this write reveals (`died` or `restored_from_backup`). See below.                                                                                                                 |

The `character_update` schema permits every character field except `id`. `name` must
remain a nonempty string; every optional field, including `description`, may be
supplied with `null` to clear its prior value. A later `description` replaces the
previous one; the latest value in effect at the viewed chapter wins, under the same
reader-order and story-time rules as `current_state`. A list supplied for `aliases`
replaces the complete previous list. A
character introduction or update must not use a reference until its target entity has
been seeded or introduced. Character life status is an ordered `status_events` list
(ADR-0033). A write may include one or more events that write reveals; it does not
repeat earlier events and cannot clear the list with `null`. Each event has a `date`,
a `kind` of `died` or `restored_from_backup`, an optional `backup_date` on a restore,
and an optional `event_id` on a death. The event takes effect at its own `date` once
its revealing chapter is inside Read through; current status is the latest event of
the longest prefix of accumulated events known at the soft ceiling (`status_event`
on the projected character), stopping at the first event not yet known. The
chapter file is the reveal key. Each event `date` must be on or before the revealing
chapter's header `date`. Consecutive events in the merged list must have comparable
dates (`compareNarrativeDates` non-null and ≤ 0); overlapping unequal-precision
dates are rejected, and equal dates fall back to chapter or array order.
`backup_date`, when present, must be on or before the
restore date. When a `died` event names an `event_id` and that event has a `date`,
the two canonical dates must be identical. `restored_from_backup` is allowed only
immediately after `died`; `died` is allowed when the list is empty so far or
immediately after a restore. No ordering comparison is imposed between `birth_date`
and a death date. A new replicant made from someone else's backup is a new character
with `parent_id`, not a restore.

`birth_chapter` is allowed only on chapter-authored characters. It names the current
or an earlier canonical chapter whose structured facts explicitly place the birth or
cloning there; it is not an introduction- or reveal-provenance shortcut. For a
replicant, an explicitly initial activation qualifies only when the same facts identify
it as the newly created identity's first activation. Reactivation, restart, transfer,
recovery, or bringing an existing identity online does not qualify. Zero-state
characters cannot carry the field. Later updates may set, replace, or clear it, and
the effective value follows ordinary reader/story-time projection.

`parent_id` uses the same character model for replicant lineage and biological
genealogy. It identifies one direct source parent: for a replicant, the character
state or backup from which the child was copied, not necessarily the operator who
initiated creation. The field is optional, may be set, replaced, or cleared through
ordinary character updates, and is projected under the existing reader-order and
story-time rules. Zero-state characters use whole-snapshot reference resolution, so
their relative authoring-array order is irrelevant. Chapter introductions still
resolve only against zero state, earlier chapters, or earlier introductions in the
same chapter. A second biological parent may be recorded as `other_parent_id` (ADR-0042) when
the source names two; anything beyond two is still not modelled. `parent_id` is
the parent the source names first. `other_parent_id` requires `parent_id`, must
differ from it and from the character, resolves like `parent_id`, and is never
allowed on a character that carries `replicant_of`. The model still imposes no
cycle check, character-type restriction, creator field, or authored reverse child
list. Consumers may derive reverse genealogy from the effective forward references.

`parent_source` (ADR-0039) records where a record's `parent_id` comes from:
`chapter` (the chapter text) or `genealogy_supplement` (a book's genealogy front
matter, such as the Book 4 Bob genealogy). It is optional, and an absent value reads
as `chapter`. It is allowed only in a record that sets `parent_id`: the schema
requires `parent_id` beside it on a character (`dependentRequired`), and a non-null
`parent_id` beside it on an update. It describes that one write, not the character,
so it is editorial provenance like `supersedes`: no projection carries it, the
reader-facing views ignore it, and it never changes what any ceiling shows. A later
write that replaces the parent states its own provenance.

`replicant_of` (ADR-0035) names the original whose mind the character is a
replicant of: every Bob carries `character:robert-johansson`, whatever his
`parent_id`, and the original carries none. It is identity, not state: it is not a
soft-ceiling property, so a write is visible from its chapter's Read through at every
soft ceiling, and `effective_date` does not affect it. Updates may set, replace, or
clear it. Its target resolves like `parent_id`. It is not a structural reference for
supplemental mentions: a mention of the original stays valid beside it. After the
zero state and after each chapter, on reading-order values, semantic validation
rejects a character that is `replicant_of` itself, a target that itself carries
`replicant_of`, and a character whose `parent_id` points to a character carrying
`replicant_of` without carrying the same value. A replicant without `parent_id` is
valid. The inspector type label reads "Character · a Bob" for
`character:robert-johansson`, "Character · Replicant" for any other target.

Inspector consumers may derive a selected character's direct-parent-first ancestor
chain from the effective projected `parent_id` values. Traversal stops at a missing
parent or repeated ID. When the character has `other_parent_id`, the Lineage
section also shows one "Other parent" row for that character and does not walk
that parent's ancestors (ADR-0042). `birth_chapter` and `birth_date` remain independent optional
metadata; neither is inferred from the other.

`current_state` does not establish a character location. A character location is only
confirmed by an appearance with an effective location. From reader-visible appearances
whose effective story dates are known at the soft ceiling (the chapter's latest date in
a chapter view, the requested date in a date view; a year or month counts for its whole
period), the generated projection exposes a `last_known_location` only when one appearance has
a uniquely latest narrative moment. Identical calendar portions and overlapping
unequal-precision facts use the shared chapter fallback after any authoritative
suffix comparison. The generated value records `location_id`,
`source_chapter`, and `effective_date`; it is labelled as a last-known sighting and
must not be treated as current presence or used to position the character on the map.

### Aliases on other entity types

Locations, species, technologies, organizations, vessels and events
(BOB-20261204-47E4RX) accept the same optional `aliases` as a character: an array of
unique nonempty strings. Their updates accept the same array or `null` to clear it.
As with characters, a list replaces the complete previous list. Aliases are
identity, not state: the latest-read list at Read through applies at every soft
ceiling, and a list from a chapter after Read through is never searched or shown.
Use them for an entity that the book renames, for example a pre-reveal name. The
renaming update sets the new `name` and keeps the old one in `aliases`, so search
still finds the entity by the name the reader first met.
The Chronicle shows no alias entries for technology and event updates: those types still accept `aliases` for search, but their chronicles record only inception and milestones, or the event occurrence.

### Species

A species introduction uses the `species` schema above. Its only required fields are a
canonical `species:` ID and a nonempty reader-visible `name`.

Editorially, a `species:` record is reserved for a source-supported sentient,
civilization-creating population. The schema deliberately does not attempt to infer
either quality. Do not create Species-list records for animals, predators, or other
non-sentient life; keep any necessary reader-visible fact about them as concise
context in an eligible narrative field instead.

| Field          | Type                     | Meaning                                                                                                             |
| -------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `id`           | `species_id`             | Immutable stable identifier.                                                                                        |
| `name`         | nonempty string          | Reader-visible display name.                                                                                        |
| `description`  | optional nonempty string | Original reader-visible summary; it must not copy book text.                                                        |
| `picture_id`   | optional `asset_id`      | Chapter-controlled assignment of a manually curated image asset.                                                    |
| `homeworld_id` | optional `location_id`   | Reference to a seeded or introduced, non-transit narrative location; an explicitly unmapped location remains valid. |

The `species_update` schema permits every species field except `id`. `name` must remain
a nonempty string; `description`, `picture_id`, and `homeworld_id` may be supplied with
`null` to clear their prior values. A supplied homeworld reference must resolve to an
already seeded or introduced non-transit location.

### Technology

A technology introduction uses the `technology` schema. Its required fields are a
canonical `technology:` ID and a nonempty reader-visible `name`; its only optional
field is original plain-text `description`. `technology_update` permits `name` or
`description`, never `id`; `description` may be `null` to clear it. A technology has
no relationship, ownership, location, asset, physical, or rendering fields.

A `technology_update` may also carry `milestone` (ADR-0036): a short original
plain-text label, 1–80 characters with no square brackets, that marks the update as
a major update. The Chronicle shows it as "Major update" with the label at the
update's story date; updates without it produce no Chronicle entry. It is update
metadata, never projected onto the technology, and it never stands alone: the update
still writes `name` or `description`. The Extractor sets it.

### Organization

An organization introduction uses the `organization` schema. Its required fields are a
canonical `organization:` ID and a nonempty reader-visible `name`; its optional fields
are original plain-text `description` and reader-visible `current_state`.
`organization_update` permits `name`, `description`, or `current_state`, never `id`;
either optional field may be `null` to clear it. Organizations do not imply membership,
ownership, location, assets, or other relationships.

### Vessel

A vessel introduction uses the `vessel` schema. Its required fields are a canonical
`vessel:` ID and a nonempty reader-visible `name`; its optional fields are original
plain-text `description` and reader-visible `current_state`. One unified vessel
record may represent a named spacecraft, a reusable design, or the ship family named
after its first vessel; there is no separate instance/design identity layer.
`vessel_update` permits `name`, `description`, or `current_state`, never `id`;
either optional field may be `null` to clear it. A vessel carries no inferred
ownership, asset, physical, or rendering facts.

### Event

An event introduction uses the `event` schema above. Its only required fields are a
canonical `event:` ID and a nonempty reader-visible `name`.

| Field             | Type                                           | Meaning                                                                                                                      |
| ----------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `id`              | `event_id`                                     | Immutable stable identifier.                                                                                                 |
| `name`            | nonempty string                                | Reader-visible event name.                                                                                                   |
| `location_id`     | optional `location_id`                         | Reference to any seeded or introduced narrative location, including transit or explicitly unmapped locations.                |
| `picture_id`      | optional `asset_id`                            | Chapter-controlled assignment of a manually curated image asset.                                                             |
| `date`            | optional `date`                                | Story-time occurrence date; when absent, it is dated as in `design-principles.md`.                                           |
| `description`     | optional nonempty string                       | Original reader-visible summary; it must not copy book text.                                                                 |
| `participant_ids` | optional array of unique `character_id` values | Named character participants. Omission asserts no participant information; `[]` states that no named character participates. |
| `animation_kind`  | optional enum: `battle`, `destruction`, `arrival`, `departure`, `star_destruction` | ADR-0045 playback kind of a map-visible event; omitted for static story beats. An `event_update` may set or clear it (`null`). |

The `event_update` schema permits every event field except `id`; optional fields may be
supplied with `null` to clear their prior values. A supplied list replaces the complete
previous `participant_ids` list. Each supplied location, asset, or character reference
must resolve to an already seeded or introduced entity of the matching type.

An event's effective occurrence date is its currently projected `date`. A
later reader-visible update may therefore reveal, correct, or clear an event date.
Event visibility remains governed by reader order; the occurrence date places an
already visible event in story time and never grants spoiler visibility.

Locations form a one-parent tree. `sublocations` are generated by resolving reverse
parent links, never authored as a second list. The zero-state source's nested authoring
form is flattened into those links before this derivation; chapter locations author the
same hierarchy directly through `parent_location_id` and `parent_relation`.

Only a mapped `star_system` references a reviewed astronomy-system ID. The generator
joins that system context with descendant narrative locations; it must reject an
incompatible mapped ancestry and must never invent a coordinate. An explicitly
unmapped location remains valid but cannot receive a map placement. The zero-state and
chapter sources must not copy catalogue physical components, positions, sizes,
colours, or other astronomy render facts. Source-supported book-derived survey
observations remain chapter-controlled narrative state and do not become astronomy
authority.

## Schema and semantic validation

JSON Schema validates the structural contract of every source record. Referential and
temporal rules that require looking up another record are a mandatory second validation
layer. It rejects at least:

- malformed scalar values or non-canonical IDs;
- malformed zero-state source or `books.json`, a chapter path that disagrees with its
  `chapter` value, a chapter whose book is absent from `books.json`, a chapter
  numbered past its book's `chapter_count`, or an incomplete/out-of-order generated
  chapter manifest;
- a malformed asset registry, missing or invalid role, duplicate asset ID or path, an
  unsafe static asset path, a missing or non-regular registered file under
  `public/assets/`, unsafe or non-monochrome icon SVG content, a non-SVG icon-role
  asset, or a consumer reference whose asset is missing or has the wrong role;
- a malformed species-presentation source; invalid colour; duplicate style or
  assignment; missing default; unknown species or style assignment; missing icon
  asset; or an icon asset whose role is not `species_icon`;
- a zero-state source whose fixed Solar-System root, Sol child, location kind,
  parent-relation pair, leaf representation, or astronomy reference is invalid;
- a broken zero-state location tree; duplicate IDs across its nested locations,
  entities, and chapter sources; unresolved whole-snapshot references; a child array
  whose orbital subsequence is not inner-to-outer; more than four moons under one
  planet; an incomplete or misordered required Solar inventory; or a chapter
  introduction that repeats a seeded ID;
- duplicate entity introductions; an introduction reference that does not resolve to a
  seeded entity or an earlier item in the same `introducing` array; or a chapter default
  location that is neither previously available nor introduced in that chapter;
- an introduction that lacks the complete minimum state for its type;
- more than one update object for an entity in a chapter; an update targeting an entity
  introduced by the same chapter; or an update property not allowed by that entity
  type;
- invalid update `null` use, invalid list replacement values, or invalid references;
- an invalid character ID, name, aliases list, or typed species, asset, or death-event
  reference; a character death date that conflicts with its referenced event date;
  a status event dated after its revealing chapter's header date; a
  `restored_from_backup` without a preceding `died`; a `backup_date` after the
  restore date; or an `event_id` on anything but `died`;
- an invalid species ID, name, description, picture, or homeworld reference, including
  a homeworld that is transit or has not been seeded or introduced;
- an invalid technology, organization, or vessel ID; a cross-type ID; an empty
  name; an unsupported field; or an update that attempts to change immutable `id` or
  write a field not owned by that direct entity type;
- an invalid event ID, name, description, picture, date, location, or participant
  reference; duplicate participant IDs; or a participant list that is not a complete
  replacement when updated;
- a chapter missing its required title, summary, date, or default location; an empty
  authored optional array; or an appearance array with no `lead` appearance;
- a malformed, duplicate, unresolved, later-introduced, or structurally redundant
  supplemental mention target; or an asset/non-direct entity ID in `mentions`;
- malformed or nested inline entity link markup, an empty or whitespace-padded link
  label, a link target of the wrong form or kind, an unknown or later-introduced link
  target, a zero-state link to a chapter-introduced entity, a self-link, or link
  markup or escapes in a field that does not allow links (ADR-0029);
- competing state writes from the same source chapter or otherwise equal narrative
  moments;
- a broken location parent tree; a parent/child/relation combination outside the shared
  location table; invalid transit endpoints; an unmapped descendant without explicit
  status; a forbidden or missing mapped-system astronomy reference; or incompatible
  mapped astronomy ancestry;
- a survey observation on a location whose effective kind is not `planet`,
  `dwarf_planet`, or `moon`; an invalid body class, empty colour or appearance,
  non-positive or non-finite surface gravity; or more than four direct moon children
  under one parent at a reader boundary;
- an appearance without an effective explicit location; and
- a generated activity record that does not match its controlled reason, source
  chapter, effective-date, or target contract; or a generated record or snapshot
  presented as editable source data.
