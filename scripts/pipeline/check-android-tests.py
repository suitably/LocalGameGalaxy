#!/usr/bin/env python3
"""Lists the emulator tests that ran and fails if a named one did not (#1144).

Usage: scripts/pipeline/check-android-tests.py <api level> <test method>...
Gradle's log names no tests, so a skipped one would look like a passed one.
Reads the reports of :app:connectedDebugAndroidTest on the emulator of with-android-emulator.sh.
"""
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

api, required = sys.argv[1], sys.argv[2:]
results = Path(__file__).resolve().parents[2] / "android/app/build/outputs/androidTest-results"
passed = set()
for report in sorted(results.rglob(f"TEST-nexumia-test-{api}*.xml")):
    for case in ET.parse(report).getroot().iter("testcase"):
        problem = next((tag for tag in ("skipped", "failure", "error") if case.find(tag) is not None), None)
        print(f"{problem or 'passed'}: {case.get('classname')}#{case.get('name')} ({case.get('time')} s)")
        if problem is None:
            passed.add(case.get("name"))
missing = [name for name in required if name not in passed]
if missing or not passed:
    print(f"check-android-tests: not passed on API {api}: {', '.join(missing) or 'no test at all'}", file=sys.stderr)
    print("reports:", *(p.relative_to(results) for p in results.rglob("*.xml")), file=sys.stderr)
    sys.exit(1)
