# Mesure le temps et la mémoire maximale (RSS) d’une commande : étude MVP-13b.1.
import os, sys, time, json, signal
t0=time.monotonic()
pid=os.fork()
if pid==0:
    os.execvp(sys.argv[2], sys.argv[2:])
_,status,ru=os.wait4(pid,0)
t1=time.monotonic()
res={"label":sys.argv[1],"wall_s":round(t1-t0,2),"user_s":round(ru.ru_utime,2),"sys_s":round(ru.ru_stime,2),
     "maxrss_mb":round(ru.ru_maxrss/1024,1),"exit":os.waitstatus_to_exitcode(status)}
print("MEASURE "+json.dumps(res), file=sys.stderr)
