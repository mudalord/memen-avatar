import 'dart:convert';

import 'package:visibility_detector/visibility_detector.dart';
import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';

class MemenAvatar extends StatefulWidget {
  const MemenAvatar({super.key, required this.mode, required this.onEvent});
  final String mode;
  final ValueChanged<String> onEvent;
  @override
  MemenAvatarState createState() => MemenAvatarState();
}

class MemenAvatarState extends State<MemenAvatar> {
  late final WebViewController view;
  bool ready = false, visible = true;
  final visibilityKey = UniqueKey();
  @override
  void initState() {
    super.initState();
    view = WebViewController();
    _load();
  }

  Future<void> _load() async {
    try {
      await view.setJavaScriptMode(JavaScriptMode.unrestricted);
      await view.setBackgroundColor(const Color(0xff081c30));
      await view.addJavaScriptChannel(
        'MemenEvent',
        onMessageReceived: (m) {
          if (!mounted) return;
          if (m.message == 'ready') {
            ready = true;
            setMode();
            _visibility();
          }
          widget.onEvent(m.message);
        },
      );
      await view.setNavigationDelegate(
        NavigationDelegate(
          onNavigationRequest: (r) =>
              r.url.startsWith(
                    'file:///android_asset/flutter_assets/packages/memen_avatar/assets/',
                  ) ||
                  r.url == 'about:blank'
              ? NavigationDecision.navigate
              : NavigationDecision.prevent,
        ),
      );
      await view.loadFlutterAsset('packages/memen_avatar/assets/index.html');
    } catch (e) {
      if (mounted) widget.onEvent('error:$e');
    }
  }

  void _visibility() {
    if (ready)
      view.runJavaScript("window.setVisible(" + visible.toString() + ")");
  }

  void setMode() {
    if (ready) view.runJavaScript('window.setMode(${jsonEncode(widget.mode)})');
  }

  @override
  void didUpdateWidget(MemenAvatar old) {
    super.didUpdateWidget(old);
    if (widget.mode != old.mode) setMode();
  }

  @override
  Widget build(BuildContext context) => VisibilityDetector(
    key: visibilityKey,
    onVisibilityChanged: (info) {
      visible = info.visibleFraction > 0;
      _visibility();
    },
    child: WebViewWidget(controller: view),
  );
}
