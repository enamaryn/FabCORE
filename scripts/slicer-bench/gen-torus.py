# Génère un tore bosselé en STL binaire (nu × nv × 2 triangles) pour le banc MVP-13b.1.
import struct, math, sys
def torus(path, nu, nv, R=40, r=14):
    tris=[]
    def p(i,j):
        u=2*math.pi*i/nu; v=2*math.pi*j/nv
        # bumpy surface to defeat simplification
        rr=r+1.2*math.sin(9*u)*math.cos(7*v)
        return ((R+rr*math.cos(v))*math.cos(u)+60,(R+rr*math.cos(v))*math.sin(u)+60,rr*math.sin(v)+16)
    with open(path,'wb') as f:
        f.write(b'\0'*80); f.write(struct.pack('<I',2*nu*nv))
        for i in range(nu):
            for j in range(nv):
                a=p(i,j);b=p(i+1,j);c=p(i+1,j+1);d=p(i,j+1)
                for t in ((a,b,c),(a,c,d)):
                    f.write(struct.pack('<3f',0,0,0))
                    for q in t: f.write(struct.pack('<3f',*q))
                    f.write(b'\0\0')
torus(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]))
