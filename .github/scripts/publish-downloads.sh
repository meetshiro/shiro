#!/usr/bin/env bash
# The work of .github/workflows/publish.yml, which says what it is for and sets every variable here.
# It can be run again after a failure: a file already in the bucket is checked and left alone.
set -euo pipefail

die() { echo "::error::$*"; exit 1; }
for name in R2_ACCOUNT_ID AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY; do
  [ -n "${!name:-}" ] || die "the downloads environment lacks the bucket's key ($name)"
done
[ "$GITHUB_REF_TYPE" = tag ] || die "start it on a release tag"
[[ "$RUN" =~ ^[0-9]+$ ]] || die "not a run: $RUN"
git merge-base --is-ancestor HEAD origin/main || die "this tag is not on main"
tag=$GITHUB_REF_NAME
version=${tag#v}
prefix=
if [ "$TRY" = true ]; then
  prefix=try/$tag/
else
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "$tag is no version: only a try can run on it"
fi

# 1. What to publish, read before anything is.
work=$(mktemp -d)
mkdir "$work/files"
list=$work/list
grep . <<< "$FILES" > "$list" || die "no files named"
while read -r -u 3 sha system name from extra; do
  [[ "$sha" =~ ^[0-9a-f]{64}$ && "$system" =~ ^(mac|windows|linux)$ && -z "$extra" ]] || die "not a file to publish: $sha $system $name"
  [[ "$name" =~ ^Shiro-[0-9]+\.[0-9]+\.[0-9]+-[A-Za-z0-9._-]+$ ]] || die "not a name to publish: $name"
  [ "$TRY" = true ] || [[ "$name" == "Shiro-$version-"* ]] || die "$name is not $version"
  [[ "$from" =~ ^shiro-[a-z0-9-]+/[A-Za-z0-9._-]+$ ]] || die "not a built file: $from"
done 3< "$list"
[ "$(gh run view "$RUN" --repo "$GITHUB_REPOSITORY" --json headSha --jq .headSha)" = "$GITHUB_SHA" ] || die "run $RUN did not build $tag"

# 2. The same bytes that were signed, or nothing.
while read -r -u 3 artifact; do
  gh run download "$RUN" --repo "$GITHUB_REPOSITORY" --name "$artifact" --dir "$work/ci/$artifact"
done 3< <(cut -d' ' -f4 "$list" | cut -d/ -f1 | sort -u)
while read -r -u 3 sha _ name from; do
  [ -f "$work/ci/$from" ] || die "the build left no $from"
  mv "$work/ci/$from" "$work/files/$name"
  [ "$(sha256sum < "$work/files/$name" | cut -d' ' -f1)" = "$sha" ] || die "$name is not the file that was signed"
done 3< "$list"

# 3. To the bucket. A file named by its version never changes, so it is cached for a year; the name
# without the version (the site's link) is never cached, or the release before would be served.
r2() { aws --endpoint-url "https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com" "$@"; }
exists() { # Stops the run when the bucket does not answer: that is not "no such file".
  local keys
  keys=$(r2 s3api list-objects-v2 --bucket "$BUCKET" --prefix "$1" --query 'Contents[].Key' --output text) || die "the bucket does not answer"
  tr '\t' '\n' <<< "$keys" | grep -Fxq "$1"
}
holds() { [ "$(r2 s3 cp --no-progress "s3://$BUCKET/$1" - | sha256sum | cut -d' ' -f1)" = "$2" ]; }
put() { # <name here> <path in the bucket> <cache rule> <sha256>
  r2 s3 cp --no-progress --only-show-errors --cache-control "$3" "$work/files/$1" "s3://$BUCKET/$2"
  holds "$2" "$4" || { r2 s3 rm --only-show-errors "s3://$BUCKET/$2"; die "$2 did not arrive whole: run it again"; }
  echo "published $2"
}
if [ "$TRY" = true ]; then trap 'r2 s3 rm --recursive --only-show-errors "s3://$BUCKET/$prefix"' EXIT; fi
while read -r -u 3 sha system name _; do
  path=$prefix$system/$name
  if exists "$path"; then
    holds "$path" "$sha" || die "$path is there already and is another build: it may be cached for a year, so release a higher version"
    echo "already there: $path"
  else
    put "$name" "$path" 'public, max-age=31536000, immutable' "$sha"
  fi
done 3< "$list"
while read -r -u 3 sha system name _; do
  case $name in *.app.tar.gz) continue ;; esac
  put "$name" "$prefix$system/$(sed -E 's/^Shiro-[0-9]+\.[0-9]+\.[0-9]+-/Shiro-/; s/^Shiro-x64-setup/Shiro-setup/' <<< "$name")" no-cache "$sha"
done 3< "$list"
if [ "$TRY" = true ]; then echo "tried, and removed again"; exit 0; fi

# 4. The GitHub release, a draft until the release script has published latest.json.
if ! gh release view "$tag" --repo "$GITHUB_REPOSITORY" > /dev/null 2>&1; then
  if [ -n "$NOTES" ]; then notes=(--notes "$NOTES"); else notes=(--generate-notes); fi
  gh release create "$tag" --repo "$GITHUB_REPOSITORY" --draft --verify-tag --title "Shiro $version" "${notes[@]}"
fi
gh release upload "$tag" --repo "$GITHUB_REPOSITORY" --clobber "$work"/files/*
