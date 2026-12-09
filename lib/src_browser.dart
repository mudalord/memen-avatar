import 'dart:convert';

import 'package:visibility_detector/visibility_detector.dart';

import 'dart:js_interop';
import 'dart:ui_web' as ui_web;

import 'package:flutter/material.dart';
import 'package:web/web.dart' as web;

class MemenAvatar extends StatefulWidget {
  const MemenAvatar({super.key, required this.mode, required this.onEvent, this.tip = ''});
  final String mode;
  final String tip;
  final ValueChanged<String> onEvent;
  @override
  MemenAvatarState createState() => MemenAvatarState();
}

class MemenAvatarState extends State<MemenAvatar> {
  web.HTMLIFrameElement? frame;
  late final JSFunction handler;
  bool ready = false, visible = true;
  String? _queuedText;
  final visibilityKey = UniqueKey();
  Uri get assetUri => Uri.base.resolve(ui_web.assetManager.getAssetUrl(
        'packages/memen_avatar/assets/index.html',
      ));
  String get origin => assetUri.origin;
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
          event.source != frame!.contentWindow) return;
      final data = event.data;
      if (data == null || !data.typeofEquals('string')) return;
      final s = (data as JSString).toDart;
      if (!s.startsWith('memenAvatar/')) return;
      final msg = s.substring(12);
      if (msg == 'ready') {
        ready = true;
        command('setVisible', visible);
        command('setMode', widget.mode);
        final queued = _queuedText;
        _queuedText = null;
        if (queued != null) presentTextChunk(queued);
        command('presentTip', widget.tip);
      }
      widget.onEvent(msg);
    }).toJS;
    web.window.addEventListener('message', handler);
  }

  @override
  void didUpdateWidget(MemenAvatar old) {
    super.didUpdateWidget(old);
    if (old.tip != widget.tip) command('presentTip', widget.tip);
    if (ready && old.mode != widget.mode) command('setMode', widget.mode);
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
    command('presentTextChunk', value);
  }

  /// Stops the current silent lip movement and returns the mouth to neutral.
  void stopTextSpeech() {
    _queuedText = null;
    if (ready) command('stopTextSpeech');
  }

  @override
  void dispose() {
    stopTextSpeech();
    web.window.removeEventListener('message', handler);
    frame?.remove();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => VisibilityDetector(
        key: visibilityKey,
        onVisibilityChanged: (info) {
          final wasVisible = visible;
          visible = info.visibleFraction > 0;
          if (!ready || visible == wasVisible) return;
          command('setVisible', visible);
          if (visible) command('presentTip', widget.tip);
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
              ..onload = ((web.Event event) {
                if (!mounted) return;
                command('setVisible', visible);
                command('setMode', widget.mode);
                command('presentTip', widget.tip);
              }).toJS
              ..src = assetUri.replace(queryParameters: {
                'motion': 'tip-visemes-2',
                'parentOrigin': web.window.location.origin,
              }).toString();
          },
        ),
      );
}
