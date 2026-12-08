#!/bin/sh
# Install this repository's two checks as this clone's git hooks:
#   tools/dev/book-check.py     no text from the Perils & Princesses books (Content policy)
#   tools/dev/private-check.py  no private infrastructure: hosts, IPs, box numbers, paths (first paragraph of CLAUDE.md)
# pre-commit (what is staged), commit-msg (the message) and pre-push (every commit a push sends,
# messages included, and the message of every annotated tag it sends; the private check also reads
# the commits' authors and committers, the tags' taggers and the refs' names). Git hooks are local to a
# clone, so run this once per clone: npm run hooks
set -eu
top=$(git rev-parse --show-toplevel)
hooks=$(git rev-parse --git-path hooks)
mkdir -p "$hooks"
write() {
	{
		printf '#!/bin/sh\n# Pumpkin Coach checks (installed by tools/dev/install-hooks.sh).\n'
		printf 'dev="$(git rev-parse --show-toplevel)/tools/dev"\n'
		printf '%s\n' "$2"
	} > "$hooks/$1"
	chmod +x "$hooks/$1"
}
write pre-commit 'python -I "$dev/book-check.py" --staged && exec python -I "$dev/private-check.py" --staged'
write commit-msg 'python -I "$dev/book-check.py" --text "$1" && exec python -I "$dev/private-check.py" --text "$1"'
# The push hook reads git's list of refs on stdin: keep it, and hand it to both checks.
write pre-push 'refs=$(cat)
printf "%s\n" "$refs" | python -I "$dev/book-check.py" --pre-push && printf "%s\n" "$refs" | exec python -I "$dev/private-check.py" --pre-push'
echo "book-check and private-check hooks installed in $hooks (repo: $top)"
