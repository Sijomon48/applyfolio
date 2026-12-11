package app.applyfolio.tracker;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.os.Build;
import java.time.*;
import java.util.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.json.*;

/** One inexact alarm shared by all enabled reminder categories. No job text in notifications. */
public final class Reminders extends BroadcastReceiver {
    static final String[] FLAGS={"followReminders","interviewReminders","backupReminders"};
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("privacy",Context.MODE_PRIVATE);}
    static boolean enabled(Context c){for(String k:FLAGS)if(prefs(c).getBoolean(k,false))return true;return false;}
    static PendingIntent alarm(Context c){return PendingIntent.getBroadcast(c,1,new Intent(c,Reminders.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);}
    static void refresh(Context c){
        AlarmManager am=c.getSystemService(AlarmManager.class);
        if(!enabled(c)){am.cancel(alarm(c));c.getSystemService(NotificationManager.class).cancel(10);return;}
        am.set(AlarmManager.RTC_WAKEUP,System.currentTimeMillis()+1500,alarm(c));
    }
    @Override public void onReceive(Context context,Intent intent){
        PendingResult pending=goAsync();
        new Thread(()->{try{deliver(context);}catch(Exception ignored){ }finally{pending.finish();}},"local-reminders").start();
    }
    private static synchronized void deliver(Context c) throws Exception {
        if(!enabled(c)||Vault.hasLegacy(c)||!c.getDatabasePath("applyfolio-v2.sqlite").exists())return;
        if(Build.VERSION.SDK_INT>=33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return;
        SharedPreferences p=prefs(c);
        Map<String,Long> times=new HashMap<>();
        try(Vault store=new Vault(c,false)){
            JSONArray jobs=store.read().getJSONArray("applications");
            for(int i=0;i<jobs.length();i++){
                JSONObject j=jobs.getJSONObject(i);
                if(j.getBoolean("archived")||j.getString("stage").equals("To apply"))continue;
                String date=j.getString("follow");
                if(p.getBoolean(FLAGS[0],false)&&!date.isEmpty()) times.put("f:"+j.getString("id")+":"+date,LocalDate.parse(date).atTime(9,0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli());
                if(p.getBoolean(FLAGS[1],false)){
                    JSONArray meetings=j.getJSONArray("interviews");
                    for(int m=0;m<meetings.length();m++){
                        JSONObject x=meetings.getJSONObject(m);
                        long t=Instant.parse(x.getString("instant")).toEpochMilli();
                        if(t>System.currentTimeMillis())times.put("i:"+x.getString("id")+":"+t,t-1800000);
                    }
                }
            }
        }
        long now=System.currentTimeMillis(), next=Long.MAX_VALUE;
        if(p.getBoolean(FLAGS[2],false)){
            long start=Math.max(p.getLong("remindersSince",now),p.getLong("lastBackup",0));
            long week=7L*86400000;
            long period=Math.max(1,(now-start)/week);
            times.put("b:"+start+":"+period,start+period*week);
            next=start+(period+1)*week;
        }
        Set<String> old=p.getStringSet("delivered",Collections.emptySet()), current=new HashSet<>();
        boolean due=false;
        for(Map.Entry<String,Long> entry:times.entrySet()){
            if(entry.getValue()>now){next=Math.min(next,entry.getValue());continue;}
            String key=android.util.Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(entry.getKey().getBytes(StandardCharsets.UTF_8)),android.util.Base64.NO_WRAP);
            current.add(key); if(!old.contains(key))due=true;
        }
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        if(due){
            nm.createNotificationChannel(new NotificationChannel("tasks","Tracker reminders",NotificationManager.IMPORTANCE_DEFAULT));
            PendingIntent open=PendingIntent.getActivity(c,0,new Intent(c,TrackerActivity.class),PendingIntent.FLAG_IMMUTABLE);
            nm.notify(10,new Notification.Builder(c,"tasks").setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setContentTitle("Applyfolio reminder").setContentText("Open your tracker to review scheduled tasks.")
                .setVisibility(Notification.VISIBILITY_SECRET).setContentIntent(open).setAutoCancel(true).build());
        }else if(current.isEmpty()) nm.cancel(10);
        p.edit().putStringSet("delivered",current).apply();
        AlarmManager am=c.getSystemService(AlarmManager.class);
        if(next!=Long.MAX_VALUE)am.set(AlarmManager.RTC_WAKEUP,next,alarm(c));else am.cancel(alarm(c));
    }
}
