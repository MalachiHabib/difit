v=$1; T0=$(date +%s%N)
t(){ local a=$(date +%s%N) n=$1; shift; "$@" >/tmp/$n.log 2>&1; local r=$?; echo "@@ $v $n $(( ($(date +%s%N)-a)/1000000 ))ms exit=$r"; [ $r = 0 ] || tail -15 /tmp/$n.log; }
echo "@@ $v cpus $(nproc) node $(node -v) mem $(free -g | awk '/Mem/{print $2}')G"
if [ $v = pnpm-ram ]; then mkdir /dev/shm/w && cp -r . /dev/shm/w && cd /dev/shm/w; export XDG_DATA_HOME=/dev/shm/data; fi
export PATH=/tmp/tools/node/bin:/tmp/tools/pnpm:$PATH; mkdir -p /tmp/tools/node /tmp/tools/pnpm
node_(){ curl -fsSL https://nodejs.org/dist/v26.15.1/node-v26.15.1-linux-x64.tar.gz | tar xz --strip-components=1 -C /tmp/tools/node; }
pnpm_(){ curl -fsSL https://github.com/pnpm/pnpm/releases/download/v12.30.1/pnpm-linux-x64.tar.gz | tar xz -C /tmp/tools/pnpm; }
tools(){ node_ & pnpm_ & wait; }
t tools tools
hash -r; echo "@@ $v versions $(node -v) $(pnpm -v)"
case $v in
 pnpm|pnpm-ram) t install pnpm install --frozen-lockfile;;
 pnpm-warm) t install pnpm install --frozen-lockfile; rm -rf node_modules; t reinstall-from-store pnpm install --frozen-lockfile --offline; S=$(pnpm store path); t packstore tar -I 'zstd -T0' -cf /tmp/s.tzst $S; ls -l /tmp/s.tzst | awk '{print "@@ store tar bytes",$5}'; t unpackstore tar -I zstd -xf /tmp/s.tzst -C /tmp;;
 bun) t getbun npm i -g bun; t install bun install; t vitest-bun bun --bun vitest run;;
 deno) t getdeno npm i -g deno; t install deno install --allow-scripts;;
 npm) t install npm install --no-audit --no-fund --legacy-peer-deps;;
 nmcache) echo "@@ hit=$HIT"; [ "$HIT" = true ] || t install pnpm install --frozen-lockfile;;
esac
export npm_config_verify_deps_before_run=false pnpm_config_verify_deps_before_run=false
t all pnpm run --no-bail --aggregate-output '/^(check|format|knip|test|build)$/'
grep -E 'Tests  |Duration|Failed' /tmp/all.log | sed "s/^/@@ $v /"
if [ $v = pnpm ]; then for s in check format knip test build; do t alone-$s pnpm run $s; done; fi
echo "@@ $v TOTAL $(( ($(date +%s%N)-T0)/1000000 ))ms"
