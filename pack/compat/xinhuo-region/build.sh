#!/bin/bash
set -euo pipefail
root="$(cd "$(dirname "$0")/../../.." && pwd)"
module="$root/pack/compat/xinhuo-region"
jdk="$root/tools/temurin-21/jdk-21.0.13+9/Contents/Home/bin"
libs="$root/test-server/libraries"
build="$module/build"
trap 'rm -rf "$build"' EXIT
mkdir -p "$build/classes"
find "$build/classes" -type f -delete
cp="$libs/net/neoforged/neoforge/21.1.264/neoforge-21.1.264-server.jar:$libs/net/neoforged/neoforge/21.1.264/neoforge-21.1.264-universal.jar:$libs/net/minecraft/server/1.21.1-20240808.144430/server-1.21.1-20240808.144430-srg.jar:$root/test-server/mods/Apotheosis-1.21.1-8.9.0.jar:$root/test-server/mods/Placebo-1.21.1-9.9.4.jar"
# Create 的嵌入依赖与实际服务端模组共同构成编译类路径。
(cd "$build" && "$jdk/jar" --extract --file "$root/test-server/mods/create-1.21.1-6.0.10.jar" META-INF/jarjar/)
# NeoForge bundles MixinExtras 0.5.5; compile against that existing runtime dependency.
(cd "$build" && "$jdk/jar" --extract --file "$libs/net/neoforged/neoforge/21.1.264/neoforge-21.1.264-universal.jar" META-INF/jarjar/mixinextras-neoforge-0.5.5.jar)
while IFS= read -r -d '' jar; do cp="$cp:$jar"; done < <(find "$libs" "$root/test-server/mods" "$build/META-INF/jarjar" -type f -name '*.jar' ! -name 'xinhuo-region-*.jar' -print0)
find "$module/src/main/java" -name '*.java' -print0 | xargs -0 "$jdk/javac" -proc:none --release 21 -cp "$cp" -d "$build/classes"
cp -R "$module/src/main/resources/." "$build/classes/"
"$jdk/jar" --create --file "$root/pack/mods/xinhuo-region-0.1.0.jar" -C "$build/classes" .
