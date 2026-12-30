// Original field fixture. PCs index instructions within a script.
export const ferry = {
  start: { map:'river', x:5, y:5, facing:'up' },
  maps: {
    river: {
      name:'西岸の渡し場',
      rows:[
        'TTTTTT..~~~.TTTT',
        'TT..f...~~~..fTT',
        'T.HH...~~~~....T',
        'T.HH..f.~~~..T.T',
        'T..:....~~~.f...',
        'T:::::::===::::>',
        'T..f....~~~.::..',
        'TT....f.~~~..f.T',
        'TTT.T..~~~~...TT',
        'TTTTTT..~~~.TTTT'
      ],
      npc:{x:5,y:4,script:'guard',name:'渡し守'},
      exit:'east'
    },
    cape: {
      name:'東の灯台',
      rows:[
        'TTTTT...~~~~~~~~',
        'TT...f.....~~~~~',
        'T..TT...LL..~~~~',
        'T..f....LL...~~~',
        '...T....LL.f..~~',
        '<:::::::::::..~~',
        '...f.....f...~~~',
        'T...TT.....~~~~~',
        'TT....f..~~~~~~~',
        'TTTT...~~~~~~~~~'
      ],
      npc:{x:10,y:4,script:'keeper',name:'灯台守'},
      exit:'west'
    }
  },
  scripts:{
    guard:[
      ['HAS','pass',5],
      ['SAY','ひがしの とうだいへ いくのかい？\nつうこうしょうを わたそう。'],
      ['GIVE','pass'],
      ['SAY','はしを わたって\nひがしへ まっすぐだよ。'],
      ['END'],
      ['IF','light',8],
      ['SAY','つうこうしょうを かくにんしたよ。\nきをつけて！'],
      ['END'],
      ['SET','report'],
      ['SAY','つうこうしょうを かくにんしたよ。\nここからも あかりが みえるよ！'],
      ['END']
    ],
    east:[['WARP','cape',1,5],['END']],
    west:[['WARP','river',14,5],['END']],
    keeper:[
      ['IF','light',4],
      ['SET','light'],
      ['SAY','あかりが もどったよ。\nこれで ふねも かえってこられる。'],
      ['END'],
      ['SAY','こんやも うみの むこうまで\nみえるよ。'],
      ['END']
    ]
  }
};
