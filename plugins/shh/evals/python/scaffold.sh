#!/usr/bin/env bash
set -euo pipefail
mkdir -p "$(dirname resize.py)"
cat > resize.py <<'FIXTURE'
#!/usr/bin/env python3
"""Usage: resize.py WIDTH

Resize every image in the folder.
"""
import sys


class TooWide(Exception):
    """Raised when the width is too wide."""


# Define the main function
def main():
    # Check the number of arguments
    if len(sys.argv) != 2:
        print(__doc__)  # print the docs
        return 2
    width = int(sys.argv[1])  # convert to an integer
    # The printer driver hangs above 4096, whatever its manual says.
    if width > 4096:
        raise TooWide(width)
    print("# width", width)
    return 0


sys.exit(main())
FIXTURE
git init -q
git add -A
git -c user.name=eval -c user.email=eval@example.com commit -qm "Fixture"
