#!/usr/bin/env python3
"""使用 Minecraft Java 状态协议验证真实服务，不以端口 open 代替。"""
import socket, struct, json, sys, time
def vi(n):
 b=bytearray()
 while True:
  v=n&127;n>>=7;b.append(v|(128 if n else 0))
  if not n:return bytes(b)
def rv(s):
 n=0
 for i in range(5):
  b=s.recv(1)
  if not b:raise EOFError('连接提前关闭')
  n|=(b[0]&127)<<(i*7)
  if not b[0]&128:return n
 raise ValueError('无效 VarInt')
def exact(s,n):
 b=b''
 while len(b)<n:
  c=s.recv(n-len(b))
  if not c:raise EOFError()
  b+=c
 return b
host=sys.argv[1] if len(sys.argv)>1 else '124.220.187.16'; port=25565
with socket.create_connection((host,port),15) as s:
 s.settimeout(15)
 h=host.encode();payload=vi(0)+vi(767)+vi(len(h))+h+struct.pack('>H',port)+vi(1)
 s.sendall(vi(len(payload))+payload+b'\x01\x00')
 length=rv(s);assert rv(s)==0
 response=json.loads(exact(s,rv(s)))
 print(json.dumps(response,ensure_ascii=False,indent=2))
 stamp=int(time.time()*1000);start=time.monotonic();s.sendall(b'\x09\x01'+struct.pack('>q',stamp))
 assert rv(s)==9 and rv(s)==1 and struct.unpack('>q',exact(s,8))[0]==stamp
 print('状态协议和 Ping/Pong 通过，延迟 %.1f ms'%((time.monotonic()-start)*1000))
