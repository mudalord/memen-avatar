import 'dart:async';
import 'dart:convert';

import 'package:visibility_detector/visibility_detector.dart';
import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';

class MemenAvatar extends StatefulWidget {
  const MemenAvatar({super.key, required this.mode, required this.onEvent, this.tip = ''});
  final String mode;
  final String tip;
  final ValueChanged<String> onEvent;
  @override
  MemenAvatarState createState() => MemenAvatarState();
}

class MemenAvatarState extends State<MemenAvatar> {
  late final WebViewController view;
  bool ready = false, visible = true;
  String? _queuedText;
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
      await view.setBackgroundColor(Colors.transparent);
      await view.addJavaScriptChannel(
        'MemenEvent',
        onMessageReceived: (m) {
          if (!mounted) return;
          if (m.message == 'ready') {
            ready = true;
            setMode();
            _visibility();
            final queued = _queuedText;
            _queuedText = null;
            if (queued != null) presentTextChunk(queued);
            _presentTip();
          }
          widget.onEvent(m.message);
        },
      );
      await view.setNavigationDelegate(
        NavigationDelegate(
          onNavigationRequest: (r) => r.url.startsWith(
                    'file:///android_asset/flutter_assets/packages/memen_avatar/assets/',
                  ) ||
                  r.url == 'about:blank'
              ? NavigationDecision.navigate
              : NavigationDecision.prevent,
        ),
      );
      await view.loadFlutterAsset('packages/memen_avatar/assets/portrait.html');
    } catch (e) {
      if (mounted) widget.onEvent('error:$e');
    }
  }

  void _visibility() {
    if (ready)
      view.runJavaScript("window.setVisible(" + visible.toString() + ")");
  }

  void _presentTip() {
    if (ready && visible) {
      unawaited(_runJavaScript('window.presentTip(${jsonEncode(widget.tip)})'));
    }
  }

  void setMode() {
    if (ready) view.runJavaScript('window.setMode(${jsonEncode(widget.mode)})');
  }

  /// Animates the portrait silently while a newly generated AI response appears.
  void presentTextChunk(String chunk) {
    final value = chunk.trim();
    if (value.isEmpty) {
      stopTextSpeech();
      return;
    }
    if (!ready) {
      _queuedText = value;
      return;
    }
    unawaited(_runJavaScript('window.presentTextChunk(${jsonEncode(value)})'));
  }

  /// Stops the current silent lip movement and returns the mouth to neutral.
  void stopTextSpeech() {
    _queuedText = null;
    if (ready) unawaited(_runJavaScript('window.stopTextSpeech()'));
  }

  Future<void> _runJavaScript(String script) async {
    try {
      await view.runJavaScript(script);
    } catch (_) {
      // The WebView may already be disposing while its route is closing.
    }
  }

  @override
  void didUpdateWidget(MemenAvatar old) {
    super.didUpdateWidget(old);
    if (widget.tip != old.tip) _presentTip();
    if (widget.mode != old.mode) setMode();
  }

  @override
  void dispose() {
    stopTextSpeech();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => VisibilityDetector(
        key: visibilityKey,
        onVisibilityChanged: (info) {
          final wasVisible = visible;
          visible = info.visibleFraction > 0;
          if (visible == wasVisible) return;
          _visibility();
          if (visible) _presentTip();
        },
        child: ColoredBox(
          color: Colors.transparent,
          child: WebViewWidget(controller: view),
        ),
      );
}
