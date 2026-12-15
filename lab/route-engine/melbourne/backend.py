import hmac,json,os,socket,threading,time
from pathlib import Path
from datetime import datetime
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from route import plan, LOCAL, PROFILE, OTP_PORT
LIMIT=threading.BoundedSemaphore(3)
SECRET=os.environ.get('WANDER_ROUTER_BEARER','')
def wait_for_engine():
    end=time.monotonic()+18
    while time.monotonic()<end:
        try:
            with socket.create_connection(('127.0.0.1',OTP_PORT),timeout=.35):return True
        except OSError:
            time.sleep(.35)
    return False
class Handler(BaseHTTPRequestHandler):
    def respond(self, code, body):
        data=json.dumps(body,separators=(',',':')).encode()
        if len(data)>450000:
            code,data=503,b'{"status":"unavailable","routes":[]}'
        self.send_response(code);self.send_header('Content-Type','application/json')
        self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(data)))
        self.send_header('X-Content-Type-Options','nosniff');self.end_headers();self.wfile.write(data)
    def do_GET(self):
        if self.path=='/health':
            return self.respond(200,{'service':'wanderwhiz-route-engine','region':PROFILE,'status':'alive'})
        self.respond(404,{'status':'not_found'})
    def do_POST(self):
        if self.path!='/v1/check':return self.respond(404,{'status':'not_found'})
        if not SECRET or not hmac.compare_digest(('Bearer '+SECRET).encode(),self.headers.get('Authorization','').encode()):
            return self.respond(401,{'status':'unauthorized'})
        try:
            n=int(self.headers.get('Content-Length',0))
            if n<1 or n>1024: raise ValueError()
            d=json.loads(self.rfile.read(n))
            points=[tuple(float(p) for p in d[k]) for k in ('origin','destination')]
            if any(len(p)!=2 for p in points): raise ValueError()
            when=datetime.strptime(d['date']+'T'+d['time'],'%Y-%m-%dT%H:%M').replace(tzinfo=LOCAL)
            today=datetime.now(LOCAL).date()
            if abs((when.date()-today).days)>90: return self.respond(200,{'status':'no_verified_route','routes':[]})
            if d['mode']=='transit':
                snapshot=Path(__file__).parent/'feed-checked-at'
                if not snapshot.exists() or time.time()-int(snapshot.read_text().strip())>14*86400 or (when.date()-today).days>45:
                    return self.respond(200,{'status':'no_verified_route','routes':[]})
        except (KeyError,TypeError,ValueError,OverflowError):
            return self.respond(400,{'status':'invalid_request'})
        if not LIMIT.acquire(blocking=False):return self.respond(503,{'status':'unavailable','routes':[]})
        try:
            if not wait_for_engine():return self.respond(503,{'status':'unavailable','routes':[]})
            output=plan(*points,when,d['mode'])
            output['routes']=output['routes'][:1]
            output['region']=PROFILE
            output['coverage']='partial' if d['mode']=='transit' else 'network'
            self.respond(200,output)
        except Exception as ex:
            self.log_error('routing engine error: %s',type(ex).__name__)
            self.respond(503,{'status':'unavailable','routes':[]})
        finally:
            LIMIT.release()
if __name__=='__main__':
    ThreadingHTTPServer((os.environ.get('WANDER_ROUTER_BIND','0.0.0.0'),int(os.environ.get('PORT','3000'))),Handler).serve_forever()
