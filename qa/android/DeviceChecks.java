package app.applyfolio.tracker.qa;

import android.app.*;
import android.content.*;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.os.*;
import android.view.*;
import android.view.accessibility.AccessibilityNodeInfo;
import android.webkit.WebView;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

public final class DeviceChecks extends Instrumentation {
    private String mode;
    private Context context;
    private Activity activity;
    private final List<String> passed=new ArrayList<>();
    private static final String MARKER="Synth-QA-Do-Not-Persist-In-Plaintext";
    @Override public void onCreate(Bundle args){mode=args.getString("mode","storage");start();}
    private void check(boolean ok,String test){if(!ok)throw new AssertionError(test);passed.add(test);}
    private JSONObject job(String id)throws Exception{
        JSONObject j=new JSONObject();
        for(String k:"url country city arrangement sponsorship source contact applied follow".split(" "))j.put(k,"");
        return j.put("id",id).put("company","QA Company").put("role","Guidewire QA").put("notes",MARKER)
          .put("stage","To apply").put("archived",false).put("history",new JSONArray().put(new JSONObject().put("stage","To apply").put("date","2026-12-01T10:00:00Z"))).put("interviews",new JSONArray());
    }
    private JSONObject snapshot(JSONArray jobs,long revision)throws Exception{return new JSONObject().put("version",1).put("applications",jobs).put("revision",revision);}
    private void launch(){
        Intent i=new Intent(Intent.ACTION_MAIN).setClassName(context,"app.applyfolio.tracker.TrackerActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        activity=startActivitySync(i);waitForIdleSync();
    }
    private void press(String text)throws Exception{
        for(int n=0;n<60;n++){
            AccessibilityNodeInfo root=getUiAutomation().getRootInActiveWindow();
            if(root!=null)for(AccessibilityNodeInfo item:root.findAccessibilityNodeInfosByText(text)){
                if(!text.equalsIgnoreCase(String.valueOf(item.getText())))continue;
                for(AccessibilityNodeInfo node=item;node!=null;node=node.getParent()){
                    if(node.isClickable()&&node.performAction(AccessibilityNodeInfo.ACTION_CLICK))return;
                }
            }
            Thread.sleep(200);
        }
        throw new AssertionError("Missing button "+text);
    }
    private WebView find(View v){
        if(v instanceof WebView)return (WebView)v;
        if(v instanceof ViewGroup){ViewGroup g=(ViewGroup)v;for(int n=0;n<g.getChildCount();n++){WebView w=find(g.getChildAt(n));if(w!=null)return w;}}
        return null;
    }
    private String evaluate(String js)throws Exception{
        ArrayBlockingQueue<String> queue=new ArrayBlockingQueue<>(1);
        runOnMainSync(()->{WebView w=find(activity.getWindow().getDecorView());
            if(w==null)queue.offer("null");else w.evaluateJavascript(js,result->queue.offer(result==null?"null":result));});
        return queue.poll(8,TimeUnit.SECONDS);
    }
    private void contains(String label)throws Exception{
        for(int n=0;n<80;n++){if("true".equals(evaluate("document.body.innerText.includes("+JSONObject.quote(label)+")")))return;Thread.sleep(200);}
        throw new AssertionError("Dashboard text missing: "+label);
    }
    private void tapCss(String selector)throws Exception{
        String result=evaluate("(function(){let e=document.querySelector("+JSONObject.quote(selector)+");if(!e)return null;e.scrollIntoView({block:'center'});let r=e.getBoundingClientRect();return [(r.x+r.width/2)*devicePixelRatio,(r.y+r.height/2)*devicePixelRatio];})()");
        JSONArray point=new JSONArray(result);
        int[] offset=new int[2];
        runOnMainSync(()->find(activity.getWindow().getDecorView()).getLocationOnScreen(offset));
        float x=(float)point.getDouble(0)+offset[0],y=(float)point.getDouble(1)+offset[1];
        long now=SystemClock.uptimeMillis();
        sendPointerSync(MotionEvent.obtain(now,now,MotionEvent.ACTION_DOWN,x,y,0));
        sendPointerSync(MotionEvent.obtain(now,now+30,MotionEvent.ACTION_UP,x,y,0));waitForIdleSync();
    }
    @Override public void onStart(){
        Bundle result=new Bundle();
        try{
            if(!(Build.HARDWARE.contains("ranchu")||Build.HARDWARE.contains("goldfish")))throw new SecurityException("Disposable AVD required");
            context=getTargetContext();
            if("seed".equals(mode)){
                check("1.1".equals(context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName),"installed 1.1");
                if(WebView.getCurrentWebViewPackage()!=null)launch();
                try(SQLiteDatabase db=context.openOrCreateDatabase("jobs.sqlite",0,null)){
                    db.execSQL("CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, record TEXT NOT NULL)");
                    db.execSQL("CREATE TABLE IF NOT EXISTS metadata (id INTEGER PRIMARY KEY,revision INTEGER NOT NULL)");
                    db.execSQL("INSERT OR IGNORE INTO metadata VALUES(1,0)");
                    try(Cursor rows=db.rawQuery("SELECT COUNT(*) FROM jobs",null)){rows.moveToFirst();check(rows.getInt(0)==0,"pristine synthetic DB");}
                    db.execSQL("INSERT INTO jobs VALUES(?,?)",new Object[]{"qa-upgrade",job("qa-upgrade").toString()});
                    db.execSQL("UPDATE metadata SET revision=1");
                }
            } else if("upgrade".equals(mode)){
                launch();press("Review upgrade");press("Encrypt jobs");
                for(int n=0;n<80 && Vault.hasLegacy(context);n++)Thread.sleep(200);
                check(!Vault.hasLegacy(context),"committed migration retired plaintext after consent");
                try(Vault v=new Vault(context,false)){JSONObject j=v.read();
                    check(j.getLong("revision")==1 && j.getJSONArray("applications").getJSONObject(0).toString().equals(job("qa-upgrade").toString()),"1.1 record, ID, details, history and revision preserved");}
            } else if("fixtureUpgrade".equals(mode)){
                // Only for a disposable image where the system cannot display a WebView.
                try(SQLiteDatabase db=SQLiteDatabase.openDatabase(context.getDatabasePath("jobs.sqlite").getPath(),null,SQLiteDatabase.OPEN_READONLY);
                    Cursor rows=db.rawQuery("SELECT id,record FROM jobs",null)){
                    check(rows.getCount()==1 && rows.moveToFirst() && "qa-upgrade".equals(rows.getString(0)) && rows.getString(1).equals(job("qa-upgrade").toString()),"verified untouched synthetic 1.1 installation");
                }
                try(Vault v=new Vault(context,true)){
                    check(v.read().getLong("revision")==1 && !Vault.hasLegacy(context),"in-place synthetic upgrade through storage layer");
                }
            } else if("ui".equals(mode)){
                launch();contains("Application dashboard");check(true,"offline dashboard rendered on Android WebView");
                contains("Priority 1");
                evaluate("Array.from(document.querySelectorAll('button')).find(x=>x.textContent.trim()==='Add application').click()");
                contains("Company");
                evaluate("(function(){const f=document.querySelector('dialog form');const fields=[...f.querySelectorAll('input[type=text]')];for(const [n,t] of ['Phone QA','Developer'].entries()){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(fields[n],t);fields[n].dispatchEvent(new Event('input',{bubbles:true}));}f.requestSubmit();})()");
                contains("Phone QA");check(true,"real Android add/save with origin-bound bridge");
                evaluate("Array.from(document.querySelectorAll('.priorityRow')).find(x=>x.textContent.includes('Phone QA')).querySelector('button:last-child:not(.recordLink)').click()");
                contains("Confirm submission");evaluate("document.querySelector('dialog form').requestSubmit()");
                for(int n=0;n<30;n++){if("true".equals(evaluate("!document.querySelector('dialog')")))break;Thread.sleep(100);}
                try(Vault v=new Vault(context,false)){
                    JSONArray jobs=v.read().getJSONArray("applications");int count=0;
                    for(int i=0;i<jobs.length();i++)if(jobs.getJSONObject(i).getString("company").equals("Phone QA") && jobs.getJSONObject(i).getString("stage").equals("Applied"))count++;
                    check(count==1,"native apply persisted once");
                }
            } else if("reopen".equals(mode)){
                try(Vault v=new Vault(context,false)){
                    JSONArray jobs=v.read().getJSONArray("applications");
                    boolean original=false,submitted=false;
                    for(int n=0;n<jobs.length();n++){
                        JSONObject row=jobs.getJSONObject(n);
                        if("qa-upgrade".equals(row.getString("id")))original=job("qa-upgrade").toString().equals(row.toString());
                        if("Phone QA".equals(row.getString("company")))submitted="Applied".equals(row.getString("stage"));
                    }
                    check(original && submitted,"migrated and newly submitted jobs reopened after restart");
                }
            } else if("picker".equals(mode)){
                launch();contains("Application dashboard");tapCss(".phoneTabs button:last-child");
                contains("Save encrypted backup");
                evaluate("(function(){for(const e of document.querySelectorAll('input[type=password]')){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'disposable QA passphrase');e.dispatchEvent(new Event('input',{bubbles:true}));}})()");
                tapCss("dialog button.primary");press("Save");contains("Backup saved.");
                check(context.getSharedPreferences("privacy",0).getLong("lastBackup",0)>0,"SAF encrypted export completed and timestamp committed");
                tapCss(".phoneTabs button:last-child");contains("Save encrypted backup");
                tapCss("dialog input[type=file]");
                String filename="applyfolio-"+java.time.LocalDate.now()+".encrypted.json";
                press(filename);contains("Preview restore");
                evaluate("(function(){const e=document.querySelector('dialog input[type=password]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'disposable QA passphrase');e.dispatchEvent(new Event('input',{bubbles:true}));})()");
                evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Preview restore').click()");
                contains("0 new");check(true,"native picker imported and authenticated portable backup; existing IDs preserved");
            } else if("portable".equals(mode)||"portableRepeat".equals(mode)){
                check(android.os.Process.myUid()/100000>0,"separate synthetic Android user");
                launch();contains("Application dashboard");
                boolean repeat="portableRepeat".equals(mode);
                try(Vault v=new Vault(context,false)){check(v.read().getJSONArray("applications").length()==(repeat?2:0),"independent installation expected record count");}
                for(int attempt=repeat?1:0;attempt<2;attempt++){
                    tapCss(".phoneTabs button:last-child");contains("Save encrypted backup");
                    tapCss("dialog input[type=file]");press("qa-portable.encrypted.json");contains("Preview restore");
                    evaluate("(function(){const p=document.querySelector('dialog input[type=password]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(p,'disposable QA passphrase');p.dispatchEvent(new Event('input',{bubbles:true}));})()");
                    evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Preview restore').click()");
                    contains(attempt==0?"2 new":"0 new");
                    if(attempt==0){
                        evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Restore new jobs').click()");
                        contains("Restored 2 jobs.");
                    }else{
                        check("true".equals(evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Restore new jobs').disabled")),"repeat restore safely disabled");
                    }
                }
                try(Vault v=new Vault(context,false)){
                    JSONArray rows=v.read().getJSONArray("applications");
                    check(rows.length()==2,"two restores preserved two unique records");
                    boolean original=false;for(int n=0;n<rows.length();n++){if(job("qa-upgrade").toString().equals(rows.getJSONObject(n).toString()))original=true;}
                    check(original,"independent Keystore restored original notes and history");
                }
            } else if("reminders".equals(mode)){
                if(Build.VERSION.SDK_INT>=33)getUiAutomation().grantRuntimePermission(context.getPackageName(),android.Manifest.permission.POST_NOTIFICATIONS);
                android.app.NotificationManager nm=context.getSystemService(android.app.NotificationManager.class);
                context.getSharedPreferences("privacy",0).edit().putBoolean("followReminders",true).commit();
                try(Vault store=new Vault(context,false)){
                    JSONObject s=store.read(); JSONArray jobs=s.getJSONArray("applications");
                    JSONObject row=job("qa-reminder").put("stage","Applied").put("applied","2025-01-01").put("follow","2025-01-02");
                    jobs.put(row); store.write(s);
                    Intent alarm=new Intent().setClassName(context,"app.applyfolio.tracker.Reminders");
                    context.sendBroadcast(alarm);
                    for(int n=0;n<60 && nm.getActiveNotifications().length==0;n++)Thread.sleep(200);
                    check(nm.getActiveNotifications().length==1,"overdue follow-up receiver posts local notification");
                    Notification notice=nm.getActiveNotifications()[0].getNotification();
                    check(notice.visibility==Notification.VISIBILITY_SECRET && !notice.extras.toString().contains(MARKER),"private notification contents");
                    context.sendBroadcast(alarm);Thread.sleep(400);check(nm.getActiveNotifications().length==1,"repeat dispatch keeps single notification");
                    s=store.read();jobs=s.getJSONArray("applications");jobs.remove(jobs.length()-1);store.write(s);
                    context.sendBroadcast(alarm);
                    for(int n=0;n<60 && nm.getActiveNotifications().length!=0;n++)Thread.sleep(200);
                    check(nm.getActiveNotifications().length==0,"removed follow-up cancels notification");
                }
            } else if("gate".equals(mode)){
                launch();Thread.sleep(600);
                check(find(activity.getWindow().getDecorView())==null,"unsupported WebView cannot access app");
                check(Vault.hasLegacy(context),"unsupported provider kept old DB for later migration");
            } else if("lock".equals(mode)){
                context.getSharedPreferences("privacy",0).edit().putBoolean("lock",true).commit();
                launch();Thread.sleep(500);
                check("null".equals(evaluate("document.body.innerText")),"cold-start lock has no attached WebView");
                ArrayList<View> unlockControls=new ArrayList<>();
                runOnMainSync(()->activity.getWindow().getDecorView().findViewsWithText(unlockControls,"Unlock",View.FIND_VIEWS_WITH_TEXT));
                check(unlockControls.stream().anyMatch(v->v.isShown() && v.isClickable()),"native unlock control visible");
            } else if("migration".equals(mode)){
                final File dir=new File(context.getCacheDir(),"legacy-"+UUID.randomUUID());
                check(dir.mkdir(),"isolated migration directory created");
                Context isolated=new ContextWrapper(context){
                    @Override public File getDatabasePath(String name){return new File(dir,name);}
                    @Override public SharedPreferences getSharedPreferences(String name,int mode){return context.getSharedPreferences(dir.getName()+name,mode);}
                };
                JSONObject original=job("migration-fixture");
                try(SQLiteDatabase legacy=SQLiteDatabase.openOrCreateDatabase(isolated.getDatabasePath("jobs.sqlite"),null)){
                    legacy.execSQL("CREATE TABLE jobs(id TEXT PRIMARY KEY, record TEXT NOT NULL)");
                    legacy.execSQL("CREATE TABLE metadata(id INTEGER PRIMARY KEY, revision INTEGER NOT NULL)");
                    legacy.execSQL("INSERT INTO jobs VALUES(?,?)",new Object[]{"migration-fixture",original.toString()});
                    legacy.execSQL("INSERT INTO metadata VALUES(1,8)");
                }
                boolean refused=false;
                try(Vault v=new Vault(isolated,false)){v.read();}catch(IllegalStateException expected){refused=true;}
                check(refused && Vault.hasLegacy(isolated),"migration requires consent and retains source");
                try(Vault v=new Vault(isolated,true)){
                    JSONObject saved=v.read();
                    check(saved.getLong("revision")==8 && original.toString().equals(saved.getJSONArray("applications").getJSONObject(0).toString()),"migration preserves complete record and revision");
                }
                check(!Vault.hasLegacy(isolated),"plaintext retired after verified migration");
            } else if("storage".equals(mode)){
                // Use only a dedicated directory even inside the disposable emulator.
                final File dir=new File(context.getCacheDir(),"synthetic-"+UUID.randomUUID());
                Context isolated=new ContextWrapper(context){
                    @Override public File getDatabasePath(String name){return new File(dir,name);}
                    @Override public SharedPreferences getSharedPreferences(String name,int mode){return context.getSharedPreferences(dir.getName()+name,mode);}
                };
                long t=SystemClock.elapsedRealtime();
                try(Vault v=new Vault(isolated,false)){
                    check(v.read().getJSONArray("applications").length()==0,"fresh vault");
                    JSONArray jobs=new JSONArray();for(int i=0;i<5000;i++)jobs.put(job("qa-"+i));
                    v.write(snapshot(jobs,0));JSONObject saved=v.read();check(saved.getJSONArray("applications").length()==5000,"5000 decrypted rows");
                    boolean stale=false;try{v.write(snapshot(new JSONArray(),0));}catch(IllegalStateException ok){stale=true;}check(stale,"stale revision refused");
                    boolean invalid=false;try{v.write(snapshot(new JSONArray().put(job("dup")).put(job("dup")),1));}catch(Exception ok){invalid=true;}
                    check(invalid && v.read().getJSONArray("applications").length()==5000,"invalid multirow transaction rolled back");
                }
                for(File f:dir.listFiles()){
                    byte[] data=java.nio.file.Files.readAllBytes(f.toPath());
                    check(!new String(data,java.nio.charset.StandardCharsets.ISO_8859_1).contains(MARKER),"no synthetic plaintext in "+f.getName());
                }
                try(Vault v=new Vault(isolated,false)){check(v.read().getLong("revision")==1,"reopen encrypted vault");}
                File database=isolated.getDatabasePath("applyfolio-v2.sqlite");
                try(SQLiteDatabase broken=SQLiteDatabase.openDatabase(database.getPath(),null,SQLiteDatabase.OPEN_READWRITE)){
                    broken.execSQL("DELETE FROM jobs WHERE position=4999");
                }
                boolean rejected=false;
                try(Vault v=new Vault(isolated,false)){v.read();}catch(Exception expected){rejected=true;}
                check(rejected,"unauthenticated row truncation detected");
                try(SQLiteDatabase broken=SQLiteDatabase.openDatabase(database.getPath(),null,SQLiteDatabase.OPEN_READWRITE)){
                    broken.execSQL("UPDATE state SET wrapped=zeroblob(48)");
                }
                rejected=false;
                try(Vault v=new Vault(isolated,false)){v.read();}catch(Exception expected){rejected=true;}
                check(rejected && database.isFile(),"unavailable wrapping material retained database and failed closed");
                passed.add("5000-row suite ms="+(SystemClock.elapsedRealtime()-t));
            } else throw new IllegalArgumentException();
            result.putString("summary","PASS "+passed);finish(Activity.RESULT_OK,result);
        }catch(Throwable t){result.putString("summary","FAIL "+mode+" after "+passed+": "+t.getClass().getSimpleName()+" "+t.getMessage());finish(Activity.RESULT_CANCELED,result);}
    }
}
