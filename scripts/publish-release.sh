#!/usr/bin/env bash
set -euo pipefail

tag=${RELEASE_TAG:?}
repo=${GITHUB_REPOSITORY:?}
[[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
version=${tag#v}
test "$(git rev-parse HEAD)" = "$(git rev-parse "$tag^{commit}")"
test "$version" = "$(node -p 'require("./release-config.json").version')"
feed=refs/heads/plugin-feed
temp="$(mktemp -d)"
trap 'rm -rf -- "$temp"' EXIT

# Fail closed on network errors. Ref absence is valid only for the first release.
advertised="$(git ls-remote origin "$feed")"
parent=
if [[ -n "$advertised" ]]; then
    git fetch origin "$feed"
    parent="$(git rev-parse FETCH_HEAD)"
    previous="$(git show "$parent:config.json" | jq -er .version)"
    test "$(printf '%s\n%s\n' "$previous" "$version" | sort -V | tail -1)" = "$version"
fi

cp "dist/performance-$version.zip" "$temp/performance.zip"
cp dist/install.json "$temp/install.json"
if ! gh release view "$tag" --repo "$repo" >/dev/null 2>&1; then
    gh release create "$tag" --repo "$repo" --verify-tag --draft --title "Performance Monitor $version" --generate-notes
fi

# Retry a partially uploaded draft without overwriting any uploaded assets.
for asset in performance.zip install.json; do
    if ! gh release view "$tag" --repo "$repo" --json assets --jq '.assets[].name' | grep -Fx "$asset" >/dev/null; then
        test "$(gh release view "$tag" --repo "$repo" --json isDraft --jq .isDraft)" = true
        gh release upload "$tag" "$temp/$asset" --repo "$repo"
    fi
done
if [[ "$(gh release view "$tag" --repo "$repo" --json isDraft --jq .isDraft)" = true ]]; then
    gh release edit "$tag" --repo "$repo" --draft=false --latest
fi

verify_download() {
    local url="$1" expected="$2" attempt
    for attempt in {1..20}; do
        if curl --fail --silent --show-error --location --max-time 30 "$url" -o "$temp/download" &&
            cmp -s "$expected" "$temp/download"; then
            return 0
        fi
        sleep 6
    done
    echo "The published download did not match the built asset: $url" >&2
    return 1
}
release="https://github.com/$repo/releases"
verify_download "$release/download/$tag/performance.zip" "$temp/performance.zip"
verify_download "$release/download/$tag/install.json" "$temp/install.json"
# Publish the manifest and its verified ZIP together. Keep GitHub Releases as
# versioned mirrors; MeshCentral 1.3.2 drops the query on archive redirects.
export GIT_INDEX_FILE="$temp/feed-index"
if [[ -n "$parent" ]]; then git read-tree "$parent"; else git read-tree --empty; fi
git update-index --add --cacheinfo "100644,$(git hash-object -w release-config.json),config.json"
git update-index --add --cacheinfo "100644,$(git hash-object -w "$temp/install.json"),versions/$tag/config.json"
archive_blob="$(git hash-object -w "$temp/performance.zip")"
git update-index --add --cacheinfo "100644,$archive_blob,performance.zip"
git update-index --add --cacheinfo "100644,$archive_blob,versions/$tag/performance.zip"
tree="$(git write-tree)"
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
parents=()
if [[ -n "$parent" ]]; then parents=(-p "$parent"); fi
if [[ -n "$parent" && "$tree" = "$(git rev-parse "$parent^{tree}")" ]]; then
    commit="$parent"
else
    commit="$(git commit-tree "$tree" "${parents[@]}" -m "Publish Performance Monitor $version")"
    git push origin "$commit:$feed"
fi

raw="https://raw.githubusercontent.com/$repo/$commit"
verify_download "$raw/config.json" release-config.json
verify_download "$raw/performance.zip" "$temp/performance.zip"
verify_download "$raw/versions/$tag/performance.zip" "$temp/performance.zip"
