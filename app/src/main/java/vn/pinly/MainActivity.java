package vn.pinly;

import android.app.*;
import android.os.*;
import android.Manifest;
import android.content.*;
import android.content.pm.PackageManager;
import android.location.*;
import android.provider.Settings;
import android.webkit.*;
import org.json.*;
import java.util.*;
import java.util.concurrent.*;

public class MainActivity extends Activity {
 byte[] pendingExport;
 RealLocationController realLocation; boolean awaitingRealPermission=false;
 WebView web; boolean pageReady=false; final ArrayDeque<String> pendingScripts=new ArrayDeque<>(); final ExecutorService worker=Executors.newSingleThreadExecutor(); final ExecutorService importWorker=Executors.newSingleThreadExecutor();
 @Override public void onCreate(Bundle b){super.onCreate(b); boolean running=false; for(ActivityManager.RunningServiceInfo service:((ActivityManager)getSystemService(ACTIVITY_SERVICE)).getRunningServices(Integer.MAX_VALUE)) if(MockService.class.getName().equals(service.service.getClassName())) running=true; if(!running)getSharedPreferences("session",0).edit().putString("state","idle").apply(); getWindow().setStatusBarColor(0xfff7f6fc);getWindow().setNavigationBarColor(0xfff7f6fc);getWindow().getDecorView().setSystemUiVisibility(android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
 WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE)!=0);
 web=new WebView(this);android.widget.FrameLayout root=new android.widget.FrameLayout(this);root.addView(web,new android.widget.FrameLayout.LayoutParams(-1,-1));setContentView(root); root.setOnApplyWindowInsetsListener((v,insets)->{v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());return insets.consumeSystemWindowInsets();}); web.setBackgroundColor(0xfff7f6fc);web.getSettings().setJavaScriptEnabled(true); web.getSettings().setDomStorageEnabled(true);web.getSettings().setAllowFileAccess(false);web.getSettings().setAllowContentAccess(false);web.getSettings().setUserAgentString(web.getSettings().getUserAgentString()+" Pinly/1.0");
 web.setWebViewClient(new WebViewClient(){@Override public void onPageStarted(WebView v,String url,android.graphics.Bitmap icon){pageReady=false;}
 @Override public void onPageFinished(WebView v,String url){pageReady=true;while(!pendingScripts.isEmpty())v.evaluateJavascript(pendingScripts.removeFirst(),null);}
 @Override public void onReceivedHttpError(WebView v,WebResourceRequest r,WebResourceResponse response){if("api.maptiler.com".equals(r.getUrl().getHost()))emit("mapHttpError",response.getStatusCode());}
 @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){if("appassets.androidplatform.net".equals(r.getUrl().getHost())){try {String p=r.getUrl().getPath().substring(1);return new WebResourceResponse(p.endsWith("js")?"text/javascript":p.endsWith("css")?"text/css":p.endsWith("svg")?"image/svg+xml":"text/html","UTF-8",getAssets().open(p));}catch(Exception e){return new WebResourceResponse("text/plain","UTF-8",404,"Not found",null,null);}}return super.shouldInterceptRequest(v,r);} @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){if("https".equals(r.getUrl().getScheme()) && ("www.openstreetmap.org".equals(r.getUrl().getHost()) || "www.maptiler.com".equals(r.getUrl().getHost())))try{startActivity(new Intent(Intent.ACTION_VIEW,r.getUrl()));}catch(Exception ignored){}return true;}});
 realLocation=new RealLocationController(this,new RealLocationController.Callback(){
  public void success(Location location){try{emit("realLocationResult",new JSONObject().put("lat",location.getLatitude()).put("lon",location.getLongitude()).put("accuracy",location.getAccuracy()));}catch(Exception error){emit("realLocationError","Không đọc được vị trí thật.");}}
  public void error(String message){emit("realLocationError",message);}
 });
 web.addJavascriptInterface(new Bridge(),"Android"); web.loadUrl("https://appassets.androidplatform.net/index.html"); }
 void emit(String fn,Object value){runOnUiThread(()->{if(isFinishing()||isDestroyed())return;String script=fn+"("+JSONObject.quote(String.valueOf(value))+")";if(pageReady)web.evaluateJavascript(script,null);else pendingScripts.addLast(script);});}
 @Override protected void onActivityResult(int requestCode,int resultCode,Intent data){
 super.onActivityResult(requestCode,resultCode,data);
 if(requestCode==43){if(resultCode!=RESULT_OK||data==null||data.getData()==null){pendingExport=null;emit("exportResult","Đã hủy xuất file.");return;}byte[] bytes=pendingExport;pendingExport=null;android.net.Uri target=data.getData();importWorker.execute(()->{try(java.io.OutputStream output=getContentResolver().openOutputStream(target)){if(output==null||bytes==null)throw new java.io.IOException();output.write(bytes);emit("exportResult","Đã lưu file Excel.");}catch(Exception e){emit("exportResult","Không lưu được file Excel.");}});return;}
 if(requestCode!=42)return;
 if(resultCode!=RESULT_OK||data==null||data.getData()==null){emit("importCancelled","");return;}
 android.net.Uri uri=data.getData();
 importWorker.execute(()->{try(java.io.InputStream input=getContentResolver().openInputStream(uri)){
  if(input==null)throw new java.io.IOException("Không mở được file.");
  emit("importLoaded",ExcelImporter.parse(input));
 }catch(Exception error){String message=error instanceof java.io.IOException?error.getMessage():"File không phải Excel .xlsx hợp lệ. Hãy lưu lại file bằng Excel hoặc Google Sheets.";emit("importFailed",message);}});
 }
 void requestRealLocation(){
  if(MockService.running){emit("realLocationError","Hãy dừng phiên giả lập và chờ dừng xong trước khi định vị thật.");return;}
  if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED && checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)!=PackageManager.PERMISSION_GRANTED){
   awaitingRealPermission=true;requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},9);return;
  }
  realLocation.request();
 }
 @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results){
  super.onRequestPermissionsResult(code,permissions,results);
  if(code!=9||!awaitingRealPermission)return;
  awaitingRealPermission=false;
  if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED)requestRealLocation();
  else emit("realLocationError","Cần quyền vị trí để định vị thật. Bạn có thể cấp quyền trong cài đặt ứng dụng.");
 }
 @Override protected void onStop(){
  super.onStop();
  if(realLocation!=null && (realLocation.isPending()||awaitingRealPermission)){awaitingRealPermission=false;realLocation.cancel();emit("realLocationError","Đã hủy định vị thật khi rời ứng dụng. Bấm Vị trí thật để thử lại.");}
 }
 class Bridge {
 @JavascriptInterface public void exportWorkbook(String base64){if(base64.length()>12000000){emit("exportResult","Danh sách quá lớn, hãy lọc theo ngày rồi xuất.");return;}runOnUiThread(()->{if(pendingExport!=null){emit("exportResult","Đang chờ lưu file trước.");return;}try{pendingExport=android.util.Base64.decode(base64,android.util.Base64.DEFAULT);Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,"Pinly-dia-diem.xlsx");startActivityForResult(intent,43);}catch(Exception e){pendingExport=null;emit("exportResult","Không mở được nơi lưu file.");}});}

 @JavascriptInterface public void currentLocation(){runOnUiThread(()->requestRealLocation());}
 @JavascriptInterface public void cancelRealLocation(){runOnUiThread(()->{awaitingRealPermission=false;realLocation.cancel();});}

 @JavascriptInterface public void importExcel(){runOnUiThread(()->{try{Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").addCategory(Intent.CATEGORY_OPENABLE);startActivityForResult(intent,42);}catch(Exception e){emit("importFailed","Không mở được trình chọn file trên máy.");}});}

 @JavascriptInterface public void settings(){runOnUiThread(()->{try{startActivity(new Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS));}catch(Exception e){emit("toast","Không mở được cài đặt. Hãy mở Tùy chọn nhà phát triển thủ công.");}});}
 @JavascriptInterface public void status(){emit("session",getSharedPreferences("session",0).getString("state","idle"));emit("sessionDetails",MockService.details);}
 @JavascriptInterface public void stop(){stopService(new Intent(MainActivity.this,MockService.class));emit("session","idle");}
 @JavascriptInterface public void start(double lat,double lon,int minutes,int driftRadius){runOnUiThread(()->{
 awaitingRealPermission=false;if(realLocation.isPending()){realLocation.cancel();emit("realLocationError","Đã hủy định vị thật để bắt đầu phiên giả lập.");}

 if(!Double.isFinite(lat)||!Double.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180){emit("toast","Tọa độ không hợp lệ");return;}
 if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},7);emit("toast","Cấp quyền vị trí chính xác rồi bấm bắt đầu lần nữa.");return;}
 try{AppOpsManager ops=(AppOpsManager)getSystemService(APP_OPS_SERVICE);if(ops.checkOpNoThrow(AppOpsManager.OPSTR_MOCK_LOCATION,android.os.Process.myUid(),getPackageName())!=AppOpsManager.MODE_ALLOWED)throw new SecurityException();
 if(Build.VERSION.SDK_INT>=33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED && !getPreferences(0).getBoolean("notified",false)){getPreferences(0).edit().putBoolean("notified",true).apply();requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},8);emit("toast","Bấm bắt đầu lần nữa sau khi chọn quyền thông báo.");return;}
 Intent i=new Intent(MainActivity.this,MockService.class).putExtra("lat",lat).putExtra("lon",lon).putExtra("minutes",Math.max(0,Math.min(120,minutes))).putExtra("driftRadius",Math.max(0,Math.min(29,driftRadius)));startForegroundService(i);emit("session","starting");
 }catch(Exception e){emit("setup","Chọn Pinly làm ứng dụng vị trí mô phỏng trong Tùy chọn nhà phát triển.");}
 });}
 @JavascriptInterface public void search(String query){if(query.trim().length()<2)return;worker.execute(()->{JSONArray out=new JSONArray();try{if(!Geocoder.isPresent())throw new Exception();List<Address> found=new Geocoder(MainActivity.this,new Locale("vi")).getFromLocationName(query,6);if(found!=null)for(Address a:found){JSONObject j=new JSONObject();j.put("name",a.getAddressLine(0)==null?query:a.getAddressLine(0));j.put("lat",a.getLatitude());j.put("lon",a.getLongitude());out.put(j);}emit("results",out);}catch(Exception e){emit("searchError","Không tìm kiếm được. Kiểm tra mạng hoặc nhập tọa độ / ghim trên bản đồ.");}});}
 }
 @Override protected void onDestroy(){super.onDestroy();awaitingRealPermission=false;if(realLocation!=null)realLocation.cancel();worker.shutdownNow();importWorker.shutdownNow();web.removeJavascriptInterface("Android");web.destroy();}
}
