package app.applyfolio.tracker;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.hardware.biometrics.BiometricPrompt;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.concurrent.*;
import org.json.*;

public final class TrackerActivity extends Activity {
    private static final String ORIGIN="https://appassets.androidplatform.net", HOME=ORIGIN+"/index.html";
    private static final int PICK=1, EXPORT=2, CREDENTIAL=3;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private WebView web;
    private FrameLayout root;
    private Vault vault;
    private WebMessagePort port;
    private volatile boolean foreground, locked;
    private boolean opening, authenticating, enableAfterAuth, consent;
    private long backgroundAt=-1;
    private ValueCallback<Uri[]> chooser;
    private byte[] exportBytes;
    private int exportId;
    private boolean backupExport;
    private Uri pendingImport, pendingExport;
    private boolean exportReturned,importReturned;
    private CancellationSignal prompt;
    private SharedPreferences prefs(){return Reminders.prefs(this);}
    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        locked=prefs().getBoolean("lock",false);
        if(Build.VERSION.SDK_INT>=33)setRecentsScreenshotEnabled(false);
        privacy(true);
        root=new FrameLayout(this);setContentView(root);
        if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
            android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::handleBack);
        if(Build.VERSION.SDK_INT>=35)root.setOnApplyWindowInsetsListener((v,insets)->{
            Insets b=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
            v.setPadding(b.left,b.top,b.right,b.bottom);return WindowInsets.CONSUMED;
        });
    }
    private void privacy(boolean background){
        if(background || prefs().getBoolean("secureScreen",true))getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }
    @Override protected void onPause(){privacy(true);super.onPause();}
    @Override protected void onStop(){
        foreground=false;backgroundAt=SystemClock.elapsedRealtime();
        if(prefs().getBoolean("lock",false)&&prefs().getInt("delay",0)==0)locked=true;
        if(web!=null)web.setVisibility(View.INVISIBLE);
        super.onStop();
    }
    @Override protected void onResume(){
        super.onResume();foreground=true;
        if(backgroundAt>=0 && prefs().getBoolean("lock",false) && SystemClock.elapsedRealtime()-backgroundAt>=prefs().getInt("delay",0)*60000L)locked=true;
        backgroundAt=-1;privacy(locked);display();
    }
    private void panel(String title,String action,Runnable click){
        root.removeAllViews(); LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);box.setPadding(48,72,48,48);
        TextView text=new TextView(this);text.setText(title);text.setTextSize(20);box.addView(text);
        if(click!=null){Button btn=new Button(this);btn.setText(action);btn.setOnClickListener(v->click.run());box.addView(btn);}
        root.addView(box);
    }
    private void display(){
        if(!foreground||isFinishing()||isDestroyed())return;
        if(locked){panel("Applyfolio is locked","Unlock",()->authenticate(false));return;}
        android.content.pm.PackageInfo provider=WebView.getCurrentWebViewPackage();
        if(provider==null||provider.versionName==null||!provider.versionName.matches("[0-9]+(\\..*)?")||
            Integer.parseInt(provider.versionName.split("\\.")[0])<109){
            panel("Update Android System WebView or Chrome to open this version of Applyfolio. Your jobs are retained.","Retry",this::display);return;
        }
        if(vault==null){
            if(opening)return;
            if(Vault.hasLegacy(this)&&!consent){
                panel("Upgrade your local storage","Review upgrade",()->new AlertDialog.Builder(this)
                    .setMessage("Continue to encrypt and verify your jobs, then remove the old plaintext database. A separate backup made in version 1.1 is recommended before upgrading.")
                    .setNegativeButton("Cancel",null).setPositiveButton("Encrypt jobs",(d,w)->{consent=true;display();}).show());return;
            }
            opening=true;panel("Opening your private tracker…",null,null);
            worker.execute(()->{try{Vault ready=new Vault(this,consent);runOnUiThread(()->{opening=false;if(isDestroyed()){ready.close();return;}vault=ready;Reminders.refresh(this);display();});}
                catch(Exception e){runOnUiThread(()->{opening=false;panel("Storage could not be opened. Your files were retained. Keep this installation and use a separate backup for recovery.","Retry",this::display);});}});
            return;
        }
        if(web==null)createWeb();
        if(web.getParent()==null){root.removeAllViews();root.addView(web);}
        web.setVisibility(View.VISIBLE);privacy(false);finishPicker();
    }
    private void authenticate(boolean enabling){
        if(authenticating)return;
        KeyguardManager km=getSystemService(KeyguardManager.class);
        if(!km.isDeviceSecure()){toast("Set a secure device screen lock to use this feature.");return;}
        authenticating=true;enableAfterAuth=enabling;
        if(Build.VERSION.SDK_INT>=28){
            BiometricPrompt.Builder b=new BiometricPrompt.Builder(this).setTitle("Unlock Applyfolio");
            if(Build.VERSION.SDK_INT>=30)b.setAllowedAuthenticators(android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_STRONG|android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL);
            else if(Build.VERSION.SDK_INT>=29)b.setDeviceCredentialAllowed(true);
            else b.setNegativeButton("Use device credential",getMainExecutor(),(d,w)->credential());
            prompt=new CancellationSignal();
            b.build().authenticate(prompt,getMainExecutor(),new BiometricPrompt.AuthenticationCallback(){
                @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult r){if(authenticating&&foreground)authenticated();else authenticating=false;}
                @Override public void onAuthenticationError(int code,CharSequence msg){
                    if(Build.VERSION.SDK_INT==28 && code==13 /* API 28 framework negative-button result */)return;
                    if(Build.VERSION.SDK_INT<30 && (code==11||code==12||code==1)&&authenticating){credential();return;}
                    authenticating=false;
                }
            });
        }else fingerprintOrCredential();
    }
    @SuppressWarnings("deprecation")
    private void fingerprintOrCredential(){
        android.hardware.fingerprint.FingerprintManager fp=getSystemService(android.hardware.fingerprint.FingerprintManager.class);
        if(fp==null||!fp.isHardwareDetected()||!fp.hasEnrolledFingerprints()){credential();return;}
        CancellationSignal signal=new CancellationSignal();
        prompt=signal;
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle("Unlock Applyfolio")
            .setMessage("Touch the fingerprint sensor, or use your device screen lock.")
            .setNegativeButton("Cancel",(d,w)->{authenticating=false;signal.cancel();})
            .setPositiveButton("Use device credential",(d,w)->{signal.cancel();credential();}).create();
        dialog.setOnCancelListener(d->{authenticating=false;signal.cancel();});
        dialog.show();
        fp.authenticate(null,signal,0,new android.hardware.fingerprint.FingerprintManager.AuthenticationCallback(){
            @Override public void onAuthenticationSucceeded(android.hardware.fingerprint.FingerprintManager.AuthenticationResult r){
                dialog.dismiss();if(authenticating&&foreground)authenticated();else authenticating=false;
            }
            @Override public void onAuthenticationError(int code,CharSequence msg){
                if(signal.isCanceled())return;
                dialog.dismiss();if(authenticating&&foreground)credential();else authenticating=false;
            }
        },null);
    }
    private void credential(){
        Intent i=getSystemService(KeyguardManager.class).createConfirmDeviceCredentialIntent("Applyfolio","Confirm your screen lock");
        if(i==null){authenticating=false;return;}startActivityForResult(i,CREDENTIAL);
    }
    private void authenticated(){
        if(enableAfterAuth&&!prefs().edit().putBoolean("lock",true).commit()){
            authenticating=false;enableAfterAuth=false;toast("App lock could not be saved.");return;
        }
        enableAfterAuth=false;authenticating=false;locked=false;backgroundAt=-1;display();
    }
    private void createWeb(){
        web=new WebView(this);
        WebView.setWebContentsDebuggingEnabled(false);
        WebSettings settings=web.getSettings();settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(false);
        settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);settings.setSaveFormData(false);
        web.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                Uri uri=request.getUrl();String path=uri.getPath();
                if("https".equals(uri.getScheme())&&"appassets.androidplatform.net".equals(uri.getAuthority())&&path!=null&&
                    (path.equals("/index.html")||path.matches("/assets/[A-Za-z0-9_.-]+"))){
                    String mime=path.endsWith(".js")?"application/javascript":path.endsWith(".css")?"text/css":"text/html";
                    try{return new WebResourceResponse(mime,"UTF-8",200,"OK",Collections.singletonMap("Content-Security-Policy",
                        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'"),getAssets().open(path.substring(1)));}
                    catch(IOException ignored){}
                }
                return new WebResourceResponse("text/plain","UTF-8",404,"Not found",null,null);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                Uri uri=r.getUrl();String scheme=uri.getScheme();
                if(allowed()&&r.isForMainFrame()&&r.hasGesture()&&("https".equals(scheme)||"http".equals(scheme))&&uri.getHost()!=null&&uri.getUserInfo()==null){
                    try{startActivity(new Intent(Intent.ACTION_VIEW,uri).addCategory(Intent.CATEGORY_BROWSABLE));}catch(ActivityNotFoundException e){toast("No browser available.");}
                }return true;
            }
            @Override public void onPageFinished(WebView v,String url){
                if(!HOME.equals(url)||!HOME.equals(v.getUrl()))return;
                if(port!=null)port.close();
                WebMessagePort[] pair=v.createWebMessageChannel();port=pair[0];
                port.setWebMessageCallback(new WebMessagePort.WebMessageCallback(){
                    @Override public void onMessage(WebMessagePort source,WebMessage msg){
                        if(source==port&&allowed()&&HOME.equals(web.getUrl()))handle(msg.getData());
                    }
                });
                v.postWebMessage(new WebMessage("applyfolio:ready",new WebMessagePort[]{pair[1]}),Uri.parse(ORIGIN));
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams p){
                if(!allowed()||chooser!=null){cb.onReceiveValue(null);return true;}
                chooser=cb;try{startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),PICK);}
                catch(ActivityNotFoundException e){chooser.onReceiveValue(null);chooser=null;}return true;
            }
        });
        web.loadUrl(HOME);
    }
    private boolean allowed(){return foreground&&!locked&&vault!=null&&!isDestroyed();}
    private void handle(String raw){
        if(raw==null)return;
        try{
            JSONObject req=new JSONObject(raw);int id=req.getInt("id");String op=req.getString("op");
            if(raw.length()>Vault.MAX_BYTES*2){reply(id,null,"Request exceeds the local size limit.");return;}
            if("settings".equals(op)){settings();reply(id,true,null);return;}
            if("info".equals(op)){reply(id,prefs().getLong("lastBackup",0),null);return;}
            if("export".equals(op)){beginExport(id,req.getJSONObject("data"));return;}
            if(!op.equals("read")&&!op.equals("write")){reply(id,null,"Unsupported request.");return;}
            worker.execute(()->{
                try{
                    if(!allowed())throw new IllegalStateException();
                    JSONObject result=op.equals("read")?vault.read():vault.write(req.getJSONObject("data"));
                    if(op.equals("write"))Reminders.refresh(this);
                    runOnUiThread(()->reply(id,result,null));
                }catch(Exception e){runOnUiThread(()->reply(id,null,"Storage operation failed. Reopen the tracker before retrying. Existing records were retained."));}
            });
        }catch(JSONException ignored){}
    }
    private void reply(int id,Object value,String error){
        if(port==null||isDestroyed())return;
        try{JSONObject result=new JSONObject().put("id",id);
            if(error==null&&allowed())result.put("value",value);else result.put("error",error==null?"Unlock and retry.":error);
            port.postMessage(new WebMessage(result.toString()));
        }catch(Exception ignored){}
    }
    private void beginExport(int id,JSONObject data)throws JSONException{
        if(exportBytes!=null){reply(id,null,"Finish the current export first.");return;}
        String name=data.getString("name"),mime=data.getString("mime");
        if(!name.matches("[A-Za-z0-9._-]{1,100}")||!(mime.equals("application/json")||mime.equals("text/csv"))){reply(id,null,"Invalid export.");return;}
        exportBytes=data.getString("contents").getBytes(StandardCharsets.UTF_8);
        exportId=id;backupExport=mime.equals("application/json");
        try{startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE,name),EXPORT);}
        catch(Exception e){exportBytes=null;reply(id,null,"File picker unavailable.");}
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        Uri uri=result==RESULT_OK && data!=null ? data.getData():null;
        if(uri!=null&&!"content".equals(uri.getScheme()))uri=null;
        if(code==CREDENTIAL && authenticating){if(result==RESULT_OK)authenticated();else authenticating=false;return;}
        if(code==PICK){pendingImport=uri;importReturned=true;}
        if(code==EXPORT){pendingExport=uri;exportReturned=true;}
        if(allowed())finishPicker();
    }
    private void finishPicker(){
        if(importReturned){if(chooser!=null)chooser.onReceiveValue(pendingImport==null?null:new Uri[]{pendingImport});
            chooser=null;pendingImport=null;importReturned=false;}
        if(exportReturned){exportReturned=false;Uri uri=pendingExport;pendingExport=null;
            byte[] bytes=exportBytes;exportBytes=null;int id=exportId;boolean backup=backupExport;
            if(uri==null||bytes==null){if(uri!=null)toast("Export interrupted. Choose a new file and retry.");reply(id,null,"Export cancelled.");return;}
            worker.execute(()->{try{
                try(OutputStream out=getContentResolver().openOutputStream(uri,"wt")){if(out==null)throw new IOException();out.write(bytes);out.flush();}
                if(backup)prefs().edit().putLong("lastBackup",System.currentTimeMillis()).commit();
                runOnUiThread(()->reply(id,true,null));
            }catch(Exception e){runOnUiThread(()->reply(id,null,"Export failed. Retry with a new file."));}
            finally{java.util.Arrays.fill(bytes,(byte)0);}});
        }
    }
    private void settings(){
        String[] labels={"App lock · "+state("lock",false),"Block screenshots · "+state("secureScreen",true),
            "Follow-ups · "+state(Reminders.FLAGS[0],false),"Interviews · "+state(Reminders.FLAGS[1],false),
            "Weekly backup · "+state(Reminders.FLAGS[2],false),"Auto-lock delay"};
        new AlertDialog.Builder(this).setTitle("Privacy & reminders").setItems(labels,(d,i)->{
            if(!allowed())return;
            if(i==0){
                if(!prefs().getBoolean("lock",false))authenticate(true);
                else {prefs().edit().putBoolean("lock",false).commit();toast("App lock disabled.");}
            }else if(i==1){boolean on=!prefs().getBoolean("secureScreen",true);prefs().edit().putBoolean("secureScreen",on).apply();privacy(false);toast(on?"Screenshots blocked.":"Screenshots allowed while open.");}
            else if(i==5){new AlertDialog.Builder(this).setTitle("Lock after leaving").setSingleChoiceItems(new String[]{"Immediately","1 minute","5 minutes"},java.util.Arrays.asList(0,1,5).indexOf(prefs().getInt("delay",0)),(dialog,which)->{prefs().edit().putInt("delay",new int[]{0,1,5}[which]).apply();dialog.dismiss();}).show();}
            else{String key=Reminders.FLAGS[i-2];boolean on=!prefs().getBoolean(key,false);
                prefs().edit().putBoolean(key,on).putLong("remindersSince",prefs().getLong("remindersSince",System.currentTimeMillis())).apply();
                if(on&&Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},7);
                Reminders.refresh(this);toast(on?"Reminder enabled, subject to Android notification settings.":"Reminder disabled.");}
        }).show();
    }
    private String state(String key,boolean fallback){return prefs().getBoolean(key,fallback)?"On":"Off";}
    @Override public void onRequestPermissionsResult(int code,String[] names,int[] grants){super.onRequestPermissionsResult(code,names,grants);if(code==7)Reminders.refresh(this);}
    @Override public void onBackPressed(){handleBack();}
    private void handleBack(){
        if(!allowed()||web==null){finish();return;}
        web.evaluateJavascript("Boolean(window.applyfolioBack && window.applyfolioBack())",result->{if(!"true".equals(result))finish();});
    }
    private void toast(String s){Toast.makeText(this,s,Toast.LENGTH_SHORT).show();}
    @Override protected void onDestroy(){
        foreground=false;authenticating=false;if(prompt!=null)prompt.cancel();if(port!=null)port.close();
        if(web!=null){root.removeAllViews();web.destroy();}
        worker.execute(()->{if(vault!=null)vault.close();});worker.shutdown();super.onDestroy();
    }
}
