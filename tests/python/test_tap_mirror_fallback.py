from __future__ import annotations

import io
import sys
import unittest
import urllib.error
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))

import astronomy_pipeline as pipeline
import validate_data

HTML_OUTAGE = (
    b"<!doctype html>\n<html lang=\"en\"><head>"
    b"<title>Gaia Science Archive</title></head><body></body></html>\n"
)
VOTABLE_ERROR = (
    b'<?xml version="1.0" encoding="utf-8"?>\n<VOTABLE version="1.4">'
    b'<RESOURCE type="results"><INFO name="QUERY_STATUS" value="ERROR">'
    b"Incorrect ADQL query</INFO></RESOURCE></VOTABLE>\n"
)


class FakeResponse:
    def __init__(self, body: bytes, content_type: str) -> None:
        self.body = body
        self.headers = {"Content-Type": content_type}

    def read(self) -> bytes:
        return self.body

    def __enter__(self) -> "FakeResponse":
        return self

    def __exit__(self, *_: object) -> None:
        return None


def gaia_row(source_id: str) -> dict[str, str]:
    row = {column: "" for column in pipeline.GAIA_COLUMNS}
    row["source_id"] = source_id
    return row


class ParseTapCsvTest(unittest.TestCase):
    def test_accepts_csv_result(self) -> None:
        self.assertEqual(
            pipeline.parse_tap_csv(
                b"source_id,bp_rp\n1,0.5\n", content_type="text/csv;charset=UTF-8"
            ),
            [{"source_id": "1", "bp_rp": "0.5"}],
        )

    def test_rejects_html_outage_page_even_with_http_200(self) -> None:
        with self.assertRaisesRegex(pipeline.TapResponseError, "HTML page"):
            pipeline.parse_tap_csv(HTML_OUTAGE, content_type="text/html; charset=UTF-8")
        with self.assertRaisesRegex(pipeline.TapResponseError, "HTML page"):
            pipeline.parse_tap_csv(HTML_OUTAGE)
        with self.assertRaisesRegex(pipeline.TapResponseError, "HTML page"):
            pipeline.parse_tap_csv(b"source_id\n1\n", content_type="text/html")

    def test_rejects_votable_error_document(self) -> None:
        with self.assertRaisesRegex(pipeline.TapResponseError, "XML"):
            pipeline.parse_tap_csv(VOTABLE_ERROR, content_type="application/x-votable+xml")

    def test_rejects_malformed_or_oversized_csv(self) -> None:
        with self.assertRaisesRegex(pipeline.TapResponseError, "not valid CSV"):
            pipeline.parse_tap_csv(b"source_id\n" + b'"' + b"x" * 200_000 + b'"\n')
        with self.assertRaisesRegex(pipeline.TapResponseError, "no CSV header"):
            pipeline.parse_tap_csv(b"")

    def test_rejects_header_outside_projected_contract(self) -> None:
        with self.assertRaisesRegex(pipeline.TapResponseError, "columns differ"):
            pipeline.parse_tap_csv(
                b"source_id,other\n1,2\n", expected_columns=["source_id", "bp_rp"]
            )

    def test_tap_csv_rejects_html_body_from_endpoint(self) -> None:
        with patch.object(
            pipeline.urllib.request,
            "urlopen",
            return_value=FakeResponse(HTML_OUTAGE, "text/html; charset=UTF-8"),
        ):
            with self.assertRaises(pipeline.TapResponseError):
                pipeline.tap_csv(pipeline.GAIA_URL, "SELECT 1")

    def test_tap_response_error_is_a_value_error_for_existing_fallbacks(self) -> None:
        self.assertTrue(issubclass(pipeline.TapResponseError, ValueError))


class TapMirrorFallbackTest(unittest.TestCase):
    def run_fallback(self, side_effect, queries=None):
        calls: list[tuple[str, str]] = []

        def fake_tap(endpoint: str, query: str, **_: object):
            calls.append((endpoint, query))
            return side_effect(endpoint, query)

        output = io.StringIO()
        with patch.object(pipeline, "tap_csv", fake_tap), redirect_stdout(output):
            result = pipeline.tap_csv_with_fallback(
                pipeline.GAIA_TAP_ENDPOINTS,
                queries or ["q1", "q2"],
                expected_columns=pipeline.GAIA_COLUMNS,
            )
        return result, calls, output.getvalue()

    def test_endpoint_order_is_esa_then_ari(self) -> None:
        self.assertEqual(
            pipeline.GAIA_TAP_ENDPOINTS,
            (
                "https://gea.esac.esa.int/tap-server/tap/sync",
                "https://gaia.ari.uni-heidelberg.de/tap/sync",
            ),
        )

    def test_primary_success_never_contacts_mirror(self) -> None:
        (endpoint, results), calls, _ = self.run_fallback(
            lambda endpoint, query: [gaia_row(query)]
        )
        self.assertEqual(endpoint, pipeline.GAIA_URL)
        self.assertEqual({call[0] for call in calls}, {pipeline.GAIA_URL})
        self.assertEqual(results, [[gaia_row("q1")], [gaia_row("q2")]])

    def test_html_outage_page_falls_back_to_mirror(self) -> None:
        def side_effect(endpoint: str, query: str):
            if endpoint == pipeline.GAIA_URL:
                return pipeline.parse_tap_csv(HTML_OUTAGE, content_type="text/html")
            return [gaia_row(query)]

        (endpoint, results), calls, output = self.run_fallback(side_effect)
        self.assertEqual(endpoint, pipeline.GAIA_ARI_URL)
        self.assertEqual(results, [[gaia_row("q1")], [gaia_row("q2")]])
        self.assertIn("HTML page", output)

    def test_http_5xx_outage_falls_back_to_mirror(self) -> None:
        def side_effect(endpoint: str, query: str):
            if endpoint == pipeline.GAIA_URL:
                raise urllib.error.HTTPError(endpoint, 503, "Service Unavailable", {}, io.BytesIO(b""))
            return [gaia_row(query)]

        (endpoint, _), _, output = self.run_fallback(side_effect)
        self.assertEqual(endpoint, pipeline.GAIA_ARI_URL)
        self.assertIn("503", output)

    def test_timeout_and_connection_errors_fall_back_to_mirror(self) -> None:
        for error in (TimeoutError("timed out"), urllib.error.URLError("refused")):
            def side_effect(endpoint: str, query: str, error=error):
                if endpoint == pipeline.GAIA_URL:
                    raise error
                return [gaia_row(query)]

            (endpoint, _), _, _ = self.run_fallback(side_effect)
            self.assertEqual(endpoint, pipeline.GAIA_ARI_URL)

    def test_mid_run_failure_reruns_every_query_on_one_mirror(self) -> None:
        def side_effect(endpoint: str, query: str):
            if endpoint == pipeline.GAIA_URL and query == "q2":
                raise urllib.error.HTTPError(endpoint, 502, "Bad Gateway", {}, io.BytesIO(b""))
            return [gaia_row(f"{endpoint}|{query}")]

        (endpoint, results), calls, _ = self.run_fallback(side_effect)
        self.assertEqual(endpoint, pipeline.GAIA_ARI_URL)
        self.assertEqual(
            calls,
            [
                (pipeline.GAIA_URL, "q1"),
                (pipeline.GAIA_URL, "q2"),
                (pipeline.GAIA_ARI_URL, "q1"),
                (pipeline.GAIA_ARI_URL, "q2"),
            ],
        )
        self.assertTrue(
            all(rows[0]["source_id"].startswith(pipeline.GAIA_ARI_URL) for rows in results)
        )

    def test_wrong_columns_from_endpoint_fall_back(self) -> None:
        def side_effect(endpoint: str, query: str):
            if endpoint == pipeline.GAIA_URL:
                return [{"source_id": query, "unexpected": ""}]
            return [gaia_row(query)]

        (endpoint, _), _, _ = self.run_fallback(side_effect)
        self.assertEqual(endpoint, pipeline.GAIA_ARI_URL)

    def test_all_endpoints_failing_raises_with_every_reason(self) -> None:
        def side_effect(endpoint: str, query: str):
            raise urllib.error.HTTPError(endpoint, 503, "Service Unavailable", {}, io.BytesIO(b""))

        with self.assertRaises(RuntimeError) as raised:
            self.run_fallback(side_effect)
        message = str(raised.exception)
        self.assertIn(pipeline.GAIA_URL, message)
        self.assertIn(pipeline.GAIA_ARI_URL, message)

    def test_gaia_query_is_portable_across_mirrors(self) -> None:
        query = pipeline.gaia_query(["1", "2"])
        self.assertTrue(query.endswith("ORDER BY source_id"))
        self.assertNotIn("ORDER BY g.source_id", query)


class MirrorProvenanceValidationTest(unittest.TestCase):
    def test_validator_accepts_exactly_the_pinned_gaia_endpoints(self) -> None:
        endpoints, table = validate_data.EXPECTED_SOURCE_CONTRACTS["gaia_dr3"]
        self.assertEqual(tuple(endpoints), pipeline.GAIA_TAP_ENDPOINTS)
        self.assertEqual(table, "gaiadr3.gaia_source + pinned left joins")

    def test_source_schema_lists_the_same_gaia_endpoints(self) -> None:
        schema = pipeline.read_json(ROOT / "data/schema/astronomy-source-extract.schema.json")
        properties = schema["$defs"]["gaia_source"]["allOf"][1]["properties"]
        self.assertEqual(
            tuple(properties["endpoint"]["enum"]), pipeline.GAIA_TAP_ENDPOINTS
        )


class WdsReuseFallbackTest(unittest.TestCase):
    def setUp(self) -> None:
        import gzip
        import json
        import tempfile

        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        source = Path(self.tmp.name)
        self.wds_path = source / "wds-precise.txt.gz"
        self.format_path = source / "wdsweb-format.txt"
        contents = b"line one\nline two\n"
        with self.wds_path.open("wb") as raw:
            with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as packed:
                packed.write(contents)
        self.format_path.write_bytes(b"format\n")
        self.manifest = {
            "schema_version": "2.0.0", "catalogue": "wds", "endpoint": pipeline.WDS_URL,
            "format_url": pipeline.WDS_FORMAT_URL, "retrieved_at": "2026-11-24T18:54:24+00:00",
            "last_modified": "x", "format_last_modified": "y",
            "compressed_sha256": pipeline.sha256(self.wds_path),
            "uncompressed_sha256": pipeline.sha256_bytes(contents),
            "format_sha256": pipeline.sha256(self.format_path), "row_count": 2,
            "acknowledgement": "ack", "candidate_row_count": 1, "candidate_sha256": "c",
        }
        (source / "wds-membership.json").write_text(
            json.dumps({"schema_version": "1.0.0", "source": self.manifest, "rows": []})
        )
        for name, value in (
            ("SOURCE_DIR", source), ("WDS_PATH", self.wds_path), ("WDS_FORMAT_PATH", self.format_path)
        ):
            patcher = patch.object(pipeline, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_tls_failure_reuses_verified_pinned_snapshot(self) -> None:
        error = urllib.error.URLError("CERTIFICATE_VERIFY_FAILED")
        output = io.StringIO()
        with patch.object(pipeline, "_write_wds", side_effect=error), redirect_stdout(output):
            manifest = pipeline.fetch_wds_or_reuse_pinned()
        expected = dict(self.manifest)
        expected.pop("candidate_row_count")
        expected.pop("candidate_sha256")
        self.assertEqual(manifest, expected)
        self.assertIn("reusing the pinned WDS snapshot", output.getvalue())

    def test_successful_download_is_used(self) -> None:
        with patch.object(pipeline, "_write_wds", return_value={"fresh": True}):
            self.assertEqual(pipeline.fetch_wds_or_reuse_pinned(), {"fresh": True})

    def test_unverifiable_pinned_snapshot_fails_refresh(self) -> None:
        self.format_path.write_bytes(b"tampered\n")
        with patch.object(pipeline, "_write_wds", side_effect=TimeoutError("timed out")):
            with self.assertRaisesRegex(RuntimeError, "does not verify"):
                pipeline.fetch_wds_or_reuse_pinned()


if __name__ == "__main__":
    unittest.main()
