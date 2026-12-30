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
      ['SAY','東の灯台へ行くのかい？　通行証を渡そう。'],
      ['GIVE','pass'],
      ['SAY','橋を渡って、東へまっすぐだよ。'],
      ['END'],
      ['IF','light',8],
      ['SAY','通行証を確認しました。気をつけて！'],
      ['END'],
      ['SET','report'],
      ['SAY','通行証を確認しました。灯台の明かりがここからも見えるよ！'],
      ['END']
    ],
    east:[['WARP','cape',1,5],['END']],
    west:[['WARP','river',14,5],['END']],
    keeper:[
      ['IF','light',4],
      ['SET','light'],
      ['SAY','灯りが戻ったよ。これで船も帰ってこられる。'],
      ['END'],
      ['SAY','今夜も海の向こうまで見えるよ。'],
      ['END']
    ]
  }
};
