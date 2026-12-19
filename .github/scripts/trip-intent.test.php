<?php
// usage: php .github/scripts/trip-intent.test.php
require __DIR__ . '/../../webapp/api/lib/holidays.php';
require __DIR__ . '/../../webapp/api/lib/chat/tools.php';

$fails = 0;
$eq = function (string $name, $got, $want) use (&$fails) {
    if ($got === $want) { echo "  ok   $name\n"; return; }
    echo "  FAIL $name: wanted " . var_export($want, true) . ', got ' . var_export($got, true) . "\n";
    $fails++;
};

$eq('typed karaoke invite', trip_guess_invite('wanna go to karaoke tonight?', ''), 'karaoke');
$eq('typed dinner invite', trip_guess_invite("Let\u{2019}s go out for dinner", ''), 'date');
$eq('typed shop invite', trip_guess_invite("how about we visit Annalie's shop", ''), 'shop');
$eq('typed cards invite', trip_guess_invite('up for some blackjack?', ''), 'cards');
$eq('why dont we is a yes', trip_guess_invite("why don't we play cards", ''), 'cards');
$eq('yes to her ask', trip_guess_invite('yeah sure!', '[A:smile] Hey... wanna go sing karaoke with me?'), 'karaoke');
$eq('yes to her list picks his', trip_guess_invite('yes, blackjack', 'Shop or blackjack?'), 'cards');
$eq('yes to a list is ambiguous', trip_guess_invite('yes', 'Shop or blackjack?'), '');
$eq('yes to no question', trip_guess_invite('yes', 'I had dinner already.'), '');
$eq('mention is not an invite', trip_guess_invite('I went to karaoke yesterday', ''), '');
$eq('negated invite', trip_guess_invite("I don't want to go shopping", ''), '');
$eq('later is not now', trip_guess_invite("let's go shopping later", ''), '');
$eq('typed watch invite', trip_guess_invite('wanna watch a movie together?', ''), 'watch');
$eq('movie night', trip_guess_invite("let's do a movie night", ''), 'watch');
$eq('watch your mouth is no invite', trip_guess_invite("let's watch your mouth", ''), '');
$eq('two trips named', trip_guess_invite("let's do dinner then karaoke", ''), '');
$eq('asked on a date', trip_guess_invite('wanna go on a date?', ''), 'date');
$eq('set a date is no invite', trip_guess_invite("let's set a date for the move", ''), '');
$eq('cinema invite', trip_guess_invite("let's go to the cinema", ''), 'watch');
$eq('the movies', trip_guess_invite('wanna go to the movies?', ''), 'watch');
$eq('arcade invite', trip_guess_invite("let's hit the arcade", ''), 'arcade');
$eq('claw machine', trip_guess_invite('wanna try the claw machine?', ''), 'arcade');
$eq('ski invite', trip_guess_invite("let's go skiing this weekend", ''), 'ski');
$eq('ski is not skip', trip_guess_invite("let's skip it", ''), '');
$eq('cook invite', trip_guess_invite('wanna cook dinner together?', ''), 'cook');
$eq('i cooked is no invite', trip_guess_invite('I cooked dinner yesterday', ''), '');
$eq('christmas market invite', trip_guess_invite('wanna go to the christmas market?', ''), 'holiday');
$eq('ice skating is the market', trip_guess_invite("let's go ice skating", ''), 'holiday');
$eq('skating is not skiing', in_array('ski', trip_words_in('go skating with me'), true), false);
$eq('market held back', holiday_outing('xmas'), '');
$eq('placeholder holiday has no outing', holiday_outing('halloween'), '');
$eq('unknown holiday', holiday_get('nope'), null);

$eq('reply yes', trip_reply_accepts("[A:happy] Yes! Let's go, I'll grab my coat."), true);
$eq('reply cant wait', trip_reply_accepts("Can't wait!"), true);
$eq('reply no', trip_reply_accepts('Hmm, not today. Maybe later?'), false);
$eq('reply yes but', trip_reply_accepts("I'd love to, but I can't right now."), false);
$eq('reply unrelated', trip_reply_accepts('What song would you pick?'), false);
$eq("reply i'll go", trip_reply_accepts("Fine.\nI'll go."), true);
$eq("reply i'm going", trip_reply_accepts("[A:smile] I'm going."), true);
$eq("i'm going to is not a yes", trip_reply_accepts("I'm going to stay right here."), false);

exit($fails ? 1 : 0);
