import 'dart:convert';

import 'package:visibility_detector/visibility_detector.dart';

import 'dart:js_interop';
import 'dart:ui_web' as ui_web;

import 'package:flutter/material.dart';
import 'package:web/web.dart' as web;

class MemenAvatar extends StatefulWidget {
  const MemenAvatar({super.key, required this.mode, required this.onEvent});
  final String mode;
  final ValueChanged<String> onEvent;
  @override
  MemenAvatarState createState() => MemenAvatarState();
}

class MemenAvatarState extends State<MemenAvatar> {
  web.HTMLIFrameElement? frame;
  late final JSFunction handler;
  bool ready = false, visible = true;
  final visibilityKey = UniqueKey();
  String get origin => web.window.location.origin;
  void command(String name, [Object? arg]) => frame?.contentWindow?.postMessage(
    jsonEncode([name, arg]).toJS,
    origin.toJS,
  );
  @override
  void initState() {
    super.initState();
    handler = ((web.MessageEvent event) {
      if (!mounted ||
          event.origin != origin ||
          frame?.contentWindow == null ||
          event.source != frame!.contentWindow)
        return;
      final data = event.data;
      if (data == null || !data.typeofEquals('string')) return;
      final s = (data as JSString).toDart;
      if (!s.startsWith('memenAvatar/')) return;
      final msg = s.substring(12);
      if (msg == 'ready') {
        ready = true;
        command('setVisible', visible);
        command('setMode', widget.mode);
      }
      widget.onEvent(msg);
    }).toJS;
    web.window.addEventListener('message', handler);
  }

  @override
  void didUpdateWidget(MemenAvatar old) {
    super.didUpdateWidget(old);
    if (ready && old.mode != widget.mode) command('setMode', widget.mode);
  }

  @override
  void dispose() {
    web.window.removeEventListener('message', handler);
    frame?.remove();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => VisibilityDetector(
    key: visibilityKey,
    onVisibilityChanged: (info) {
      visible = info.visibleFraction > 0;
      if (ready) command('setVisible', visible);
    },
    child: HtmlElementView.fromTagName(
      tagName: 'iframe',
      onElementCreated: (Object e) {
        frame = e as web.HTMLIFrameElement;
        frame!
          ..style.border = '0'
          ..style.width = '100%'
          ..style.height = '100%'
          ..setAttribute('allow', 'autoplay')
          ..src = ui_web.assetManager.getAssetUrl(
            'packages/memen_avatar/assets/index.html',
          );
      },
    ),
  );
}
