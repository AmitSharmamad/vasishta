#!/bin/bash
# Runs a command and kills it if free memory falls under $FLOOR%, or swap grows by 1 GB while it runs.
LOG=$1; shift
used() { sysctl -n vm.swapusage | awk '{print $6}' | tr -dc '0-9.'; }
base=$(used)
"$@" > "$LOG" 2>&1 &
PID=$!
low=100
while kill -0 $PID 2>/dev/null; do
  free=$(memory_pressure | tail -1 | tr -dc '0-9')
  swap=$(used)
  [ "$free" -lt "$low" ] && low=$free
  if [ "$free" -lt "${FLOOR:-25}" ] || awk "BEGIN{exit !($swap - $base > 1024)}"; then echo "KILLED: free ${free}% swap ${swap}M, ${base}M at the start" | tee -a "$LOG"; kill -9 $PID; break; fi
  sleep 1
done
echo "lowest free ${low}%" | tee -a "$LOG"
