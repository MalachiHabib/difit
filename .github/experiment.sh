t(){ local a=$(date +%s%N) n=$1; shift; "$@" >/tmp/$n.log 2>&1; local r=$?; echo "@@ $n $(( ($(date +%s%N)-a)/1000000 ))ms exit=$r $(grep -E 'Tests  ' /tmp/$n.log | tr -s ' ')"; [ $r = 0 ] || grep -E 'FAIL|Error' /tmp/$n.log | head -8; }
V=node_modules/.bin/vitest
for i in 1 2; do
t base $V run
t w4 $V run --maxWorkers=4
t w6 $V run --maxWorkers=6
t threads $V run --pool=threads --maxWorkers=4
TMPDIR=/dev/shm t ramtmp $V run --maxWorkers=4
done
for p in page page-mocks node node-mocks; do t only-$p $V run --maxWorkers=4 --project $p; done
t shard1 $V run --maxWorkers=4 --shard=1/2
t shard2 $V run --maxWorkers=4 --shard=2/2
