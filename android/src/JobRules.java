package app.applyfolio.tracker;

import java.time.*;
import java.util.*;
import org.json.*;

final class JobRules {
    private static final Set<String> STAGES=new HashSet<>(Arrays.asList("To apply","Applied","Screening","Interview","Offer","Rejected"));
    private static String text(JSONObject obj,String key) throws JSONException {
        Object value=obj.get(key);
        if(!(value instanceof String))throw new JSONException("Invalid text");
        return (String)value;
    }
    static void validate(JSONObject job) throws Exception {
        for(String k:"id company role applied url country city arrangement sponsorship source contact notes follow stage".split(" "))text(job,k);
        for(String k:new String[]{"id","company","role"})if(job.getString(k).trim().isEmpty())throw new JSONException("Missing field");
        String stage=job.getString("stage"),follow=job.getString("follow"),applied=job.getString("applied");
        if(!STAGES.contains(stage)||!(job.get("archived") instanceof Boolean))throw new JSONException("Invalid job");
        if(stage.equals("To apply")){if(!applied.isEmpty()||!follow.isEmpty())throw new JSONException("Invalid pending job");}
        else LocalDate.parse(applied);
        if(!follow.isEmpty())LocalDate.parse(follow);
        JSONArray history=job.getJSONArray("history"),interviews=job.getJSONArray("interviews");
        for(int i=0;i<history.length();i++){
            JSONObject h=history.getJSONObject(i);
            if(!STAGES.contains(text(h,"stage")))throw new JSONException("Invalid stage history");
            Instant.parse(text(h,"date"));
        }
        for(int i=0;i<interviews.length();i++){
            JSONObject meeting=interviews.getJSONObject(i);
            text(meeting,"id");text(meeting,"title");text(meeting,"time");
            ZoneId.of(text(meeting,"zone")); Instant.parse(text(meeting,"instant"));
        }
    }
}
