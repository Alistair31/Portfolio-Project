import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haven_app/pages/parent_portal_page.dart';

/// Réponse type de GET /api/reports/track.
Map<String, dynamic> fakeReport({String status = 'IN_PROGRESS'}) => {
      'type': 'CYBER',
      'status': status,
      'createdAt': '2026-11-20T08:30:00.000Z',
      'updatedAt': '2026-11-21T14:05:00.000Z',
      'timeline': [
        {'status': 'IN_PROGRESS', 'at': '2026-11-21T14:05:00.000Z'},
      ],
    };

void main() {
  Widget buildPage({Future<Map<String, dynamic>> Function(String)? track}) =>
      MaterialApp(home: ParentPortalPage(trackReport: track ?? (_) async => fakeReport()));

  Future<void> submitCode(WidgetTester tester, String code) async {
    await tester.enterText(find.byType(TextField), code);
    await tester.tap(find.text('Accéder au suivi'));
  }

  testWidgets('shows code entry screen initially', (tester) async {
    await tester.pumpWidget(buildPage());

    expect(find.text('Suivez la situation\nde votre enfant.'), findsOneWidget);
    expect(find.text('Accéder au suivi'), findsOneWidget);
    expect(find.text('Suivi du signalement'), findsNothing);
  });

  testWidgets('shows Haven portal header label', (tester) async {
    await tester.pumpWidget(buildPage());
    expect(find.text('Haven · Portail parents'), findsOneWidget);
  });

  testWidgets('shows snackbar when tapping access with empty code', (tester) async {
    await tester.pumpWidget(buildPage());

    await tester.tap(find.text('Accéder au suivi'));
    await tester.pump();

    expect(find.text('Saisis un code de suivi.'), findsOneWidget);
    expect(find.text('Suivi du signalement'), findsNothing);
  });

  testWidgets('sends the trimmed code and shows a loading indicator while waiting', (tester) async {
    final completer = Completer<Map<String, dynamic>>();
    String? received;
    await tester.pumpWidget(buildPage(track: (code) {
      received = code;
      return completer.future;
    }));

    await submitCode(tester, '  HVN-AB12-CD34  ');
    await tester.pump();

    expect(received, 'HVN-AB12-CD34');
    expect(find.byType(CircularProgressIndicator), findsOneWidget);

    completer.complete(fakeReport());
    await tester.pumpAndSettle();
    expect(find.byType(CircularProgressIndicator), findsNothing);
  });

  testWidgets('shows tracking view with type and status once the API answers', (tester) async {
    await tester.pumpWidget(buildPage());

    await submitCode(tester, 'HVN-AB12-CD34');
    await tester.pumpAndSettle();

    expect(find.text('Suivi du signalement'), findsOneWidget);
    expect(find.text('Accéder au suivi'), findsNothing);
    expect(find.text('Cyberharcèlement'), findsOneWidget);
    expect(find.text('En cours'), findsWidgets);
  });

  testWidgets('timeline shows reception and pending resolution', (tester) async {
    await tester.pumpWidget(buildPage());

    await submitCode(tester, 'HVN-TEST');
    await tester.pumpAndSettle();

    expect(find.text('Signalement reçu'), findsOneWidget);
    expect(find.text('Résolution'), findsOneWidget);
  });

  testWidgets('closed report has no pending resolution step', (tester) async {
    await tester.pumpWidget(buildPage(track: (_) async => fakeReport(status: 'CLOSED')));

    await submitCode(tester, 'HVN-TEST');
    await tester.pumpAndSettle();

    expect(find.text('Clôturé'), findsOneWidget);
    expect(find.text('Résolution'), findsNothing);
  });

  testWidgets('unknown code shows the API error and stays on entry screen', (tester) async {
    await tester.pumpWidget(buildPage(track: (_) async => throw Exception('Code de suivi introuvable')));

    await submitCode(tester, 'HVN-NOPE');
    await tester.pumpAndSettle();

    expect(find.text('Code de suivi introuvable'), findsOneWidget);
    expect(find.text('Suivi du signalement'), findsNothing);
    expect(find.text('Accéder au suivi'), findsOneWidget);
  });

  testWidgets('tracking view shows Contacter établissement button', (tester) async {
    await tester.pumpWidget(buildPage());

    await submitCode(tester, 'HVN-TEST');
    await tester.pumpAndSettle();

    expect(find.textContaining("Contacter l'établissement"), findsOneWidget);
  });

  testWidgets('contact dialog shows school info', (tester) async {
    await tester.pumpWidget(buildPage());

    await submitCode(tester, 'HVN-TEST');
    await tester.pumpAndSettle();

    await tester.tap(find.textContaining("Contacter l'établissement"));
    await tester.pumpAndSettle();

    expect(find.textContaining('Lycée Saint-Joseph'), findsOneWidget);
  });
}
