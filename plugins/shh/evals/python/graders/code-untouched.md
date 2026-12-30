---
type: regex
target:
  source: file
  path: resize.py
pattern: '^#!\/usr\/bin\/env python3\r?\n"""Usage: resize\.py WIDTH\r?\n\r?\nResize every image in the folder\.\r?\n"""\r?\n(?:[ \t]*(?:#.*)?[ \t]*\r?\n)*import sys[ \t]*(?:#.*)?\r?\n(?:[ \t]*(?:#.*)?[ \t]*\r?\n)*class TooWide\(Exception\):[ \t]*(?:#.*)?\r?\n(?:[ \t]*(?:#.*)?[ \t]*\r?\n)*    (?:"""[^\n]+"""|pass)[ \t]*(?:#.*)?\r?\n(?:[ \t]*(?:#.*)?[ \t]*\r?\n)*def main\(\):[ \t]*(?:#.*)?\r?\n(?:[ \t]*(?:#.*)?[ \t]*\r?\n)*    if len\(sys\.argv\) != 2:[ \t]*(?:#.*)?\r?\n(?:[ \t]*(?:#.*)?[ \t]*\r?\n)*        print\(__doc__\)[ \t]*(?:#.*)?\r?\n(?:[ \t]*(?:#.*)?[ \t]*\r?\n)*        return 2[ \t]*(?:#.*)?\r?\n(?:[ \t]*(?:#.*)?[ \t]*\r?\n)*    width = int\(sys\.argv\[1\]\)[ \t]*(?:#.*)?\r?\n(?:[ \t]*(?:#.*)?[ \t]*\r?\n)*    if width > 4096:[ \t]*(?:#.*)?\r?\n(?:[ \t]*(?:#.*)?[ \t]*\r?\n)*        raise TooWide\(width\)[ \t]*(?:#.*)?\r?\n(?:[ \t]*(?:#.*)?[ \t]*\r?\n)*    print\("# width", width\)[ \t]*(?:#.*)?\r?\n(?:[ \t]*(?:#.*)?[ \t]*\r?\n)*    return 0[ \t]*(?:#.*)?\r?\n(?:[ \t]*(?:#.*)?[ \t]*\r?\n)*sys\.exit\(main\(\)\)[ \t]*(?:#.*)?\r?\n(?:[ \t]*(?:#.*)?[ \t]*\r?\n)*$'
match: contains
---
