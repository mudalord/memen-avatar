import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';

class MemenAvatar extends StatefulWidget {
  const MemenAvatar({super.key, required this.mode,required this.onEvent});
  final String mode;
  final ValueChanged<String> onEvent;
  @override
  MemenAvatarState createState()=>MemenAvatarState();
}
class MemenAvatarState extends State<MemenAvatar>{
  late final WebViewController view;
  bool ready=false;
  @override
  void initState(){super.initState();view=WebViewController();_load();}
  Future<void> _load() async {
    try{
      await view.setJavaScriptMode(JavaScriptMode.unrestricted);
      await view.setBackgroundColor(const Color(0xff081c30));
      await view.addJavaScriptChannel('MemenEvent',onMessageReceived:(m){
        if(!mounted)return;
        if(m.message=='ready'){ready=true;setMode();}
        widget.onEvent(m.message);
      });
      await view.setNavigationDelegate(NavigationDelegate(onNavigationRequest:(r)=>
        r.url.startsWith('file:///android_asset/flutter_assets/packages/memen_avatar/assets/') || r.url=='about:blank'
          ? NavigationDecision.navigate : NavigationDecision.prevent));
      await view.loadFlutterAsset('packages/memen_avatar/assets/index.html');
    }catch(e){if(mounted)widget.onEvent('error:$e');}
  }
  /// Applies the current conversation mode to the renderer. The optional
  /// argument keeps the public controller compatible with older integrations
  /// that called `setMode()` without parameters.
  void setMode([String? mode]) {
    if (ready) {
      view.runJavaScript('window.setMode(${jsonEncode(mode ?? widget.mode)})');
    }
  }
  void say(String text){if(ready){view.runJavaScript('void window.say(${jsonEncode(text)})');}else{widget.onEvent('error:El personaje aún está cargando.');}}
  void stopVoice(){if(ready)view.runJavaScript('window.stopVoice()');}
  @override
  void didUpdateWidget(MemenAvatar old){super.didUpdateWidget(old);if(widget.mode!=old.mode)setMode();}
  @override
  Widget build(BuildContext context)=>WebViewWidget(controller:view);
}
