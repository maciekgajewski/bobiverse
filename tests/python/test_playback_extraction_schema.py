"""ADR-0045 task 1: schema checks for animation_kind and journey_timing."""

import copy
import json
import unittest
from pathlib import Path

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[2]
SCHEMA = json.loads(
    (ROOT / "data" / "schema" / "narrative-data-model.schema.json").read_text()
)


def validator(definition: str) -> Draft202012Validator:
    schema = {
        "$schema": SCHEMA["$schema"],
        "$defs": SCHEMA["$defs"],
        "$ref": f"#/$defs/{definition}",
    }
    return Draft202012Validator(schema)


VALID_TIMING = {
    "departure_date": "2201-06",
    "departure_precision": "month",
    "duration": {"value": 8, "unit": "months"},
    "duration_precision": "approximate",
    "duration_frame": "calendar",
    "source_chapter": "1.3",
    "note": "Trip length stated approximately.",
    "cruise_speed_c": 0.5,
    "drive_generation": "fixture-generation",
    "timing_method": "explicit",
    "origin_id": "location:alpha",
}


class PlaybackExtractionSchemaTest(unittest.TestCase):
    def assertValid(self, definition: str, value: object) -> None:
        errors = list(validator(definition).iter_errors(value))
        self.assertEqual(errors, [], [error.message for error in errors])

    def assertInvalid(self, definition: str, value: object) -> None:
        self.assertNotEqual(list(validator(definition).iter_errors(value)), [])

    def test_animation_kinds(self) -> None:
        for kind in ["battle", "destruction", "arrival", "star_destruction"]:
            self.assertValid(
                "event", {"id": "event:fixture", "name": "Fixture", "animation_kind": kind}
            )
            self.assertValid(
                "event_update",
                {"entity_id": "event:fixture", "animation_kind": kind},
            )
        self.assertValid("event", {"id": "event:fixture", "name": "Fixture"})
        self.assertValid(
            "event_update", {"entity_id": "event:fixture", "animation_kind": None}
        )
        self.assertInvalid(
            "event",
            {"id": "event:fixture", "name": "Fixture", "animation_kind": "lane_opening"},
        )
        self.assertInvalid(
            "event",
            {"id": "event:fixture", "name": "Fixture", "animation_kind": "departure"},
        )

    def test_valid_journey_timing(self) -> None:
        self.assertValid("journey_timing", VALID_TIMING)
        self.assertValid(
            "journey_timing",
            {"cruise_speed_c": 0.75, "source_chapter": "2.1", "timing_method": "explicit", "origin_id": "location:alpha"},
        )
        self.assertValid(
            "appearance",
            {"character_id": "character:fixture", "role": "lead", "journey_timing": VALID_TIMING},
        )

    def test_journey_timing_requires_origin_id(self) -> None:
        timing = copy.deepcopy(VALID_TIMING)
        del timing["origin_id"]
        self.assertInvalid("journey_timing", timing)

    def test_invalid_journey_timing(self) -> None:
        cases = {
            "derived method": {"timing_method": "fallback"},
            "unknown field": {"quote": "x"},
            "missing source": {"source_chapter": None},
            "bad chapter": {"source_chapter": "chapter 2"},
            "bad precision": {"departure_precision": "hour"},
            "bad date": {"departure_date": "2201-13"},
            "speed too high": {"cruise_speed_c": 1},
            "speed zero": {"cruise_speed_c": 0},
            "duration zero": {"duration": {"value": 0, "unit": "days"}},
            "duration unit": {"duration": {"value": 1, "unit": "weeks"}},
            "duration extra": {"duration": {"value": 1, "unit": "days", "x": 1}},
            "bad frame": {"duration_frame": "proper"},
            "generation slug": {"drive_generation": "Gen One"},
            "bad origin": {"origin_id": "alpha"},
            "long note": {"note": "x" * 201},
            "empty note": {"note": ""},
        }
        for name, change in cases.items():
            with self.subTest(name):
                timing = copy.deepcopy(VALID_TIMING)
                for key, value in change.items():
                    if value is None:
                        timing.pop(key)
                    else:
                        timing[key] = value
                self.assertInvalid("journey_timing", timing)
        self.assertInvalid(
            "journey_timing", {"source_chapter": "1.3", "timing_method": "explicit"}
        )


if __name__ == "__main__":
    unittest.main()
