// 默认LC能把普通金属铸成货币；关闭这一旁路与反熔，保留等值换币和币堆收纳。
ServerEvents.recipes(e=>e.remove({type:'lightmanscurrency:coin_mint'}));
