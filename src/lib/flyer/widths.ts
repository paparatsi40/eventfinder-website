// How wide each letter is in the fonts of the flyers, so that a flyer can be laid out without a
// browser and before its fonts are there. Made by measuring each letter with measureText at
// 1000 px in a browser; it only has to be made again if a file of public/fonts changes.

/** The letters measured. Any other one counts as a wide one. */
export const LETTERS = " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~\u00a0¡¢£¤¥¦§¨©ª«¬®¯°±²³´µ¶·¸¹º»¼½¾¿ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýþÿıŒœˆ˚˜–—‘’‚“”„•…‹›⁄€™−";

/** By font and weight: above and below the line (the font, "É", "H" and "g"), and the letters, two digits of base 36 each. */
export const WIDTHS: Record<string, { up: number; down: number; accent: number; capital: number; tail: number; letters: string }> = {
  inter500: {
    up: 969, down: 241, accent: 953, capital: 734, tail: 219,
    letters:
      '7f8gdqhrhyrli58pa9a9ehij8fcu8faahybjh4hfi8grhifvhhhi8f8rijijijenrajpi9kdk2grgdkskp7kfzj4fppdl0lbhuldi0hyi5kkjp' +
      'rvjhjchta9aaa9d9cv9dfsh6g1h6gbajh8gq7070fj70oogqgsh6h6arez9ggqfzn1fhfzfjc89mc8ij7f8gg1h8khfh85fsgqpecpgwijihcx' +
      'cpijcgcn9dgogp8f8c8qdhgwmpnuovenjpjpjpjpjpjprvkdgrgrgrgr7k7k7k7kknl0lblblblblbijlbkkkkkkkkjchzhifsfsfsfsfsfspf' +
      'g1gbgbgbgb70707070gcgqgsgsgsgsgsijgsgqgqgqgqfzh6fz70s1robx8we0dwrs7p7p75d6d3cjetpab4b45iioh9ij',
  },
  inter700: {
    up: 969, down: 241, accent: 953, capital: 734, tail: 219,
    letters:
      '6l9efci1i7s8io9fahahfjiv9ad09aasiqbzhihyishai1g6i3i19a9jivivivfks8kriekkk2gvgbkukr7tg8jzfppwl6lfi0lli9i7ijkckr' +
      'sukikbigahasahdjd8a5g5higchigkb2hkhb7j7jg47jpdhbh1hihibbfka6hbgonmg4gqfxd1acd1iv6l9egchrl6fu9ffshbpecwiciviec7' +
      'crivcsd4a5hggn9aa499dmicniohpkfkkrkrkrkrkrkrsekkgvgvgvgv7t7t7t7tl4l6lflflflflfivlfkckckckckbili9g5g5g5g5g5g5pa' +
      'gcgkgkgkgk7j7j7j7jgnhbh1h1h1h1h1ivh1hbhbhbhbgqhigq7jsargcsa5dydwrs8n8n81f0ese6d6rubzbz5uj1hsiv',
  },
  inter800: {
    up: 969, down: 241, accent: 953, capital: 734, tail: 219,
    letters:
      '639ygai7icsliz9uamamg7j29td39tb4j8c9hqi9j4hmiegcigie9ta0j2j2j2g3ssleihkok3gyg9kwkt7ygekifpq7lalhi4lqieicitk7le' +
      'tfl5kwivamb4amdpdgamgchqgjhqgpbehrhn7v7vgh7vprhnh7hqhqbofxamhnh3nzgih6g5diasdij2639ygji2lkg3a7fshnped0j7j2idbr' +
      'ctj2czdeamhygl9tb79ldpj7nzovpzg3lelelelelelesrkogygygygy7y7y7y7ylelalhlhlhlhlhj2lhk7k7k7k7kwiziqgcgcgcgcgcgcp7' +
      'gjgpgpgpgp7v7v7v7vguhnh7h7h7h7h7j2h7hnhnhnhnh6hqh67vsfrbdbawdxdwrs97978kg5ftf6c6tecici62j8i4j2',
  },
  inter900: {
    up: 969, down: 241, accent: 953, capital: 734, tail: 219,
    letters:
      '5jalhdieiit0jbacasasgwj9add7adbgjrckhyiljihyirgjiviradaij9j9j9gptfm3ikksk3h1g8kyku83gkl3fpqklelji8lvikiij3k2m3' +
      'u2luljjaasbgasdwdpb5glhygrhygubqhzi18888gu88q7i1hdhyhyc2gcb3i1hkodgxhogee1b9e1j95jalgriem1gcb1fsi1ped4k6j9ibba' +
      'cvj9d7dqb5iggkadce9ydsk6ojpaqggpm3m3m3m3m3m3t3ksh1h1h1h183838383lpleljljljljljj9ljk2k2k2k2ljjdj8glglglglglglp4' +
      'grgugugugu88888888h1i1hdhdhdhdhdj9hdi1i1i1i1hohyho88slr6dwbqdwdwrs9t9t95hdgyg9b2v3d3d36bjgihj9',
  },
  anton400: {
    up: 1176, down: 329, accent: 1109, capital: 859, tail: 141,
    letters:
      '6i6dbxf6cutdeg5y8383ck9v6k8n6db9dq97dqdqdqdqdqdqdqdq6q6t8x8n8xdoo0dhdbd6dpbgb3dhdv6bcyd4b1kqdudid4dqd9ctb0d6d1' +
      'jsdgcebe8ub98ud6a58tdfdxdndudk7se0e16r7bdn6wl2dvdtdxdu9nd78hdvctjccrctaq9g609gdp6i6bddd6dkcv66chd9irawg2b8ir9w' +
      'at9y8j8l8tdmdu6i7t5wb1g2mmk6nqdpdhdhdhdhdhdhhsd6bgbgbgbg6b6b6b6bdpdudididididi9ndid6d6d6d6cecudodfdfdfdfdfdfkb' +
      'dndkdkdkdk6j6j6j6jdzdvdtdtdtdtdt9adtdvdvdvdvctdoct6ji1kjd6axds8nfn6j6g6kcwcvcz9sjo88886aelpp8n',
  },
  bebas400: {
    up: 950, down: 350, accent: 875, capital: 703, tail: 78,
    letters:
      '4g5u9cbgb4gdbl587o7obqb4587i58atb4b4b4b4b4b4b4b4b4b45858b4b4b4a3jcb5b8anbaa39kavbo5c7dbi9keybvb4aqb4b7aca4b6am' +
      'fhbaaya27oat7ob48cdwb5b8anbaa39kavbo5c7dbi9keybvb4aqb4b7aca4b6amfhbaaya27odw7ob44g5ub4b4b4b4dwb4dwki7s9cb4kidw' +
      'b4b47u7udwb9ch58dw7u7u9bi5i5i5a3b5b5b5b5b5b5g4ana3a3a3a35c5c5c5cbrbvb4b4b4b4b4b4b4b6b6b6b6ayaqbbb5b5b5b5b5b5g4' +
      'ana3a3a3a35c5c5c5cbrbvb4b4b4b4b4b4b4b6b6b6b6ayaqay5cg1g1dwdwdw8cdw5858589c9c9c8cdw58582hb4gmb4',
  },
  grotesk700: {
    up: 984, down: 292, accent: 891, capital: 703, tail: 203,
    letters:
      '728aeahogul2gf86b2auf0h886c08aasi0ckgigwhogoh6fegoh68a8ah8h8h8g2s6hmighwiifeeuiei87cgyhef2oiimisgsishkgugcioh6' +
      'oyhwhcg09yas9yh8h888g2hqgahqg1c4hqh47e7gfo7enqh4h0hqhqb0ekcoh4f8lsggh4eecy76cyh8728agmhqh8h876d6cgk0bnk0h8ecbc' +
      'ayh8a4a388hch262947ac4k0n2mworg2hmhmhmhmhmhmmthwfefefefe7c7c7c7ciiimisisisisish8isioioioiohcgsi3g2g2g2g2g2g2oa' +
      'gag1g1g1g17e7e7e7eh4h4h0h0h0h0h0h8h0h4h4h4h4h4hqh47en8rccw80c4g8oo868686eaeaeab4m6dcdchqiufch8',
  },
  serif400: {
    up: 1036, down: 335, accent: 875, capital: 672, tail: 234,
    letters:
      '6299btfheso7k167a8a8c1f18c988c9idy9qeseseyeseqdldyes8c8cf1f1f1e2odi2gmgri0ffeyi8j78dbvi6f0lzi5imfpimhgehhfi1hk' +
      'plh2gefk9i9c9if1esb4eeg5dqfye39jerg47s7tg67yo7g2f5g2fpc9c4a1freqlpfsewcx9e7f9ef16299eseseues7feib4kr9uewf1czb4' +
      '94f19l9kb4g8gz8cb46qajewjelxlke2i2i2i2i2i2i2oygrffffffff8d8d8d8di0i5imimimimimf1imi1i1i1i1geg1hweeeeeeeeeeeelt' +
      'dqe3e3e3e37s7s7s7sfcg2f5f5f5f5f5f1flfrfrfrfrewg4ew7spfnpb4b4b4esn45z5z5zbububu90p08y8y3weslaf1',
  },
  barlow800: {
    up: 1000, down: 200, accent: 891, capital: 703, tail: 219,
    letters:
      '5e7taegvc9kigt5299999rbs60936cbzcb7xc6c0dpc4c5bdc1c1816mbsbsbscgkhdpcvcocxbwbicrd16ccgdmbrf1e2cwcrclczc9d2cydm' +
      'j1d7d9ba9pbz9pbnbs6bc7c7c0c7c188c6c96060cj5xihc9c7caca92bh82c9cah3cgbxa69z5f9zdh5e7tc0e2ftee5fc9akkw81c8bsbo7k' +
      '9obs7d7s6bccea6c4d4c84c8jtiwlycgdpdpdpdpdpdpkwcobwbwbwbw6c6c6c6cdme2cwcwcwcwcwb1dxcycycycyd9crcpcbcbcbcbcbcbit' +
      'c0c1c1c1c15b5b5b5bcac9c7c7c7c7c7bscdc9c9c9c9bxc6bx5bioiy8u7k8xacfz5o5og6ahahah8djx7p7t5vdmevbs',
  },
  baloo800: {
    up: 1078, down: 524, accent: 859, capital: 625, tail: 203,
    letters:
      '5k8abejufpm7ip638h8h9rf56r9u6m9jguaxeieegqeifidefkfi767edme5dndutphfh7fviif8erigio8hbgh3e9m5ivjjg5jlgxfbfgighm' +
      'nzgpfyfk8fa08tdke58ef4gedlgaf9byfpg97u7zff7wnjg7gag9gbbfdob1g6f5lzejfbdd9d7t9ddz5k8adoe0fpgl85f6aejt9vfyeoh7a4' +
      'a1f57s7y8ag6fa6m5f66b0fyhihoj2duhfhfhfhfhfhfobfvf8f8f8f88h8h8h8hjgivjjjjjjjjjje0jjigigigigfyg1hcf4f4f4f4f4f4n3' +
      'dlf9f9f9f97u7u7u7ug9g7gagagagagaelgag6g6g6g6fbgbfb7uqfov9o7yaef1lk68666cbmbmbq8pjq91913wghlae1',
  },
  cormorant700: {
    up: 924, down: 287, accent: 797, capital: 625, tail: 281,
    letters:
      '6i7b8eembqfyjw468l8lcgb2668z5r9rd998b6aycobdcxbxdlcx5r6gbbd0bb9fk9jwgjixjlfceikbl89i9fi7f5ntkflafdlajeebhvjjic' +
      'pbhzh7gt7m9r7mawb25xbpecbte6bm8hcje57b7bdn7gllemdle9dyaj9d9ce1c8j1c8bvb9814o7vcb6i7beqc0bidu4odk8yk780d7azkk9l' +
      '98b2716z5wg0i95f6g7a91d7gvh0gk93jwjwjwjwjwjwooixfcfcfcfc9i9i9i9ijlkflalalalalab3lxjjjjjjjjh7f9g3bpbpbpbpbpbpgd' +
      'btbmbmbmbm7b7b7b7bd2emdldldldldlb2d9e1e1e1e1bvdsbv7bpwj56n8laoebn25856569z9zab90ir8g8g2pgbkib2',
  },
  archivo400: {
    up: 1035, down: 312, accent: 891, capital: 688, tail: 219,
    letters:
      '9999dwicijrsop7qatatfgic9999997qijijijijijijijijijij9999icicicgzkklmlmlmlmk2ijn5n5atijn5ijq8n5n5k2n5lmk2k2n5lm' +
      'rslmlmk2at7qaticdw99ijijijijijatijij9999ij99rsijijijijccgzccijgzq8ijgzfgat7qatic9999ijijicij7qij99m8b4ijicm899' +
      'b4icb4b499ijnm9999b4b4ijrsrsrsgzlmlmlmlmlmlmrslmk2k2k2k2atatatatlmn5n5n5n5n5n5icn5n5n5n5n5lmk2ijijijijijijijrs' +
      'ijijijijij99999999ijijijijijijijicijijijijijgzijgz99rsrs999999dwrs7q7q7qdwdwdwdwrs99994nijqeic',
  },
  lilita400: {
    up: 923, down: 220, accent: 922, capital: 703, tail: 203,
    letters:
      '587zcsn5erm6ij8dbybqfhgq8hel6dfxhrbaeleogmekfzdwfufp7p7pdgg4cig8o3i7giflh4dpd4h9hwbxcuh8c3p7i0jcfujmgeerdyhgid' +
      'qhizh3fnapgbapj3ho9qedegbsfpdiafecdx7l7jer7klwfbe9ffe7b0cia8f4ehkwfhexcma2hga2cr587zeodmk8ibbjh5cpj9e2lhh1jhdw' +
      'aqgj9s8h9xfwlo8lb67va6kcnbnko4g8i7i7i7i7i7i7phf6dkdkdkdkc0c0c0c0h8i9jcjcjcjcjcgyjchghghghgh3gjioededededededj1' +
      'bsdidididi7f7f7f7ffyfbe9e9e9e9e9gze9f4f4f4f4exhgek6xodlidcb0c8d1lx9h8qa8foeqi39xp9dtcb8pfymbgr',
  },
};
