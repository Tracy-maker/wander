import hmac,json,os,socket,threading,time
from pathlib import Path
from datetime import datetime
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from route import plan, LOCAL, PROFILE, OTP_PORT
LIMIT=threading.BoundedSemaphore(3)
SECRET=os.environ.get('WANDER_ROUTER_BEARER','')
# Regional containers opt in. Unchanged for the existing standalone launchers.
ROAD_ONLY = os.environ.get('WANDER_ROUTE_ROAD_ONLY') == '1'
REGIONAL_BUDGET = os.environ.get('WANDER_REGIONAL_ROUTING_BUDGET') == '1'
REQUEST_BUDGET = 34
ENGINE_WAIT = 23 if REGIONAL_BUDGET else 18
QUERY_BUDGET = 12

def wait_for_engine(end):
    while (remaining := end-time.monotonic())>0:
        try:
            with socket.create_connection(('127.0.0.1',OTP_PORT),timeout=min(.35,remaining)):return True
        except OSError:
            time.sleep(min(.35,max(0,end-time.monotonic())))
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
                if ROAD_ONLY:
                    return self.respond(200,{'status':'not_covered','routes':[]})
                snapshot=Path(__file__).parent/'feed-checked-at'
                if not snapshot.exists() or time.time()-int(snapshot.read_text().strip())>14*86400 or (when.date()-today).days>45:
                    return self.respond(200,{'status':'no_verified_route','routes':[]})
        except (KeyError,TypeError,ValueError,OverflowError):
            return self.respond(400,{'status':'invalid_request'})
        if not LIMIT.acquire(blocking=False):return self.respond(503,{'status':'unavailable','routes':[]})
        try:
            started=time.monotonic()
            if not wait_for_engine(started+ENGINE_WAIT):
                self.log_error('routing engine not ready after %d ms',int((time.monotonic()-started)*1000))
                return self.respond(503,{'status':'unavailable','routes':[]})
            ready=time.monotonic()
            query_timeout=min(QUERY_BUDGET,started+REQUEST_BUDGET-ready) if REGIONAL_BUDGET else 6
            try:
                if query_timeout<=0:
                    raise TimeoutError()
                output=plan(*points,when,d['mode'],query_timeout=query_timeout)
            except TimeoutError:
                self.log_error('routing engine query timed out: mode=%s ready_ms=%d compute_ms=%d',
                               d['mode'],int((ready-started)*1000),int((time.monotonic()-ready)*1000))
                return self.respond(503,{'status':'unavailable','routes':[]})
            if REGIONAL_BUDGET and time.monotonic()-started>REQUEST_BUDGET:
                self.log_error('routing engine exceeded regional request budget')
                return self.respond(503,{'status':'unavailable','routes':[]})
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
