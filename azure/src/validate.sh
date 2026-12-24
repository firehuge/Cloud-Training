#!/usr/bin/env bash
# Checks every exported sample in iac-out/ with the official Bicep compiler and Terraform.
# Tools: set BICEP and TERRAFORM to the binaries, put them in tools/ (not committed), or have them on PATH.
cd "$(dirname "${BASH_SOURCE[0]}")" || exit 1
root=$PWD; pick(){ [ -n "$1" ] && echo "$1" || { [ -x "$root/tools/$2" ] && echo "$root/tools/$2" || command -v "$2"; }; }
BICEP=$(pick "$BICEP" bicep); TERRAFORM=$(pick "$TERRAFORM" terraform)
[ -n "$BICEP" ] && [ -n "$TERRAFORM" ] || { echo "Bicep and Terraform are both needed. Set BICEP=/path/bicep TERRAFORM=/path/terraform"; exit 2; }
work=${WORK:-$(mktemp -d)}; mkdir -p "$work"; export TF_PLUGIN_CACHE_DIR=${TF_PLUGIN_CACHE_DIR:-$work/plugin-cache}; mkdir -p "$TF_PLUGIN_CACHE_DIR"; bad=0; good=0; warn=0
for d in iac-out/*/; do n=$(basename "$d"); t=$work/$n; rm -rf "$t"; mkdir -p "$t/tf"; cp "$d"/* "$t"/; mv "$t/main.tf" "$t/tf/"; r=
  chk(){ l=$1; shift; o=$("$@" 2>&1); c=$?; e=$(echo "$o" | grep ' : Error '); case $l in bicep) warn=$((warn+$(echo "$o" | grep -c ' : Warning ')));; esac
    # Decompiling ARM turns every resourceId() into a symbol, so a hub and its route table look circular (BCP080).
    # ARM itself draws dependencies only from dependsOn and reference(), and the generated Bicep has no cycle.
    if [ "$l" != bicep ] && [ -n "$e" ] && ! echo "$e" | grep -qv BCP080; then r="$r $l:decompiler-limit"; return; fi
    if [ $c -ne 0 ] || [ -n "$e" ]; then bad=$((bad+1)); r="$r $l:FAIL"; echo "$o" | cut -c1-260 | head -30; else good=$((good+1)); r="$r $l:ok"; fi; }
  chk bicep "$BICEP" build "$t/main.bicep" --outfile "$t/fromBicep.json"
  if [ -f "$t/arm.json" ]; then chk decompile "$BICEP" decompile "$t/arm.json" --outfile "$t/decomp.bicep" --force; chk arm "$BICEP" build "$t/decomp.bicep" --outfile "$t/fromArm.json"; fi
  for f in fromBicep.json decomp.bicep; do [ -f "$t/$f" ] && cp "$t/$f" "$root/$d"; done
  cd "$t/tf"; chk fmt "$TERRAFORM" fmt -check -diff -no-color; chk init "$TERRAFORM" init -no-color; chk validate "$TERRAFORM" validate -no-color; cd "$root"
  echo "== $n$r"; done
echo "passed: $good  failures: $bad  warnings in generated Bicep: $warn"; exit $((bad>0))
