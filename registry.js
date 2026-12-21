/* =============================================================
   Registry - ทะเบียนบัญชีจริง + mapping "ชื่อไฟล์ -> บัญชี/ช่องทาง"
   ใช้แท็กไฟล์ที่พนักงานส่งเข้า (ชื่อไฟล์ภาษาคน) ให้ตรงบัญชีในทะเบียน
   สร้างจากทะเบียนที่คลีนแล้ว (Google Sheet) - อัปเดตได้โดยแก้ ACCOUNTS
   ============================================================= */
const Registry = (() => {
  const ACCOUNTS = [
{
"subco": "3XB",
"provider": "",
"bank": "KBANK",
"account": "1968766313",
"accountRaw": "196-8-76631-3",
"name": "นาย นราธิป ขุนอาจ",
"type": "ถอน-ฝาก",
"channel": "K PLUS",
"source": "bank",
"file": "KB นราธิป ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "3XB",
"provider": "",
"bank": "SCB",
"account": "5034632277",
"accountRaw": "503-463227-7",
"name": "นางสาว สงกรานต์ สร้อยแก้ว",
"type": "ถอน-ฝาก",
"channel": "ENET",
"source": "bank",
"file": "SCB สงกรานต์ ถอน-ฝากว/ด/ป.pdf",
"note": ""
},
{
"subco": "3XB",
"provider": "",
"bank": "SCB",
"account": "5034625466",
"accountRaw": "503-462546-6",
"name": "นาย ชานิชน์ ชมพิมาย",
"type": "ถอน-ฝาก",
"channel": "ENET",
"source": "bank",
"file": "SCB ชานิชน์ ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "3XB",
"provider": "",
"bank": "KBANK",
"account": "1998024354",
"accountRaw": "199-8-02435-4",
"name": "นาย สุพจน์ บุญธรรม",
"type": "ถอน-ฝาก",
"channel": "K PLUS",
"source": "bank",
"file": "KB สุพจน์ ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "3XB",
"provider": "",
"bank": "KBANK",
"account": "2231661134",
"accountRaw": "223-1-66113-4",
"name": "นาย วายุ บุญสร้าง",
"type": "ถอน-ฝาก",
"channel": "K PLUS",
"source": "bank",
"file": "KB วายุ ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "3XB",
"provider": "",
"bank": "KBANK",
"account": "2308381717",
"accountRaw": "230-8-38171-7",
"name": "นาย วีรยุทธ ลายหม้อ",
"type": "ถอน-ฝาก",
"channel": "K PLUS",
"source": "bank",
"file": "KB วีรยุทธ ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "3XB",
"provider": "",
"bank": "KBANK",
"account": "1938713800",
"accountRaw": "193-8-71380-0",
"name": "นาย ประวิตร ประวาร",
"type": "ถอน-ฝาก",
"channel": "K PLUS",
"source": "bank",
"file": "KB ประวิตร ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "3XB",
"provider": "",
"bank": "KTB",
"account": "6060748201",
"accountRaw": "606-0748-201",
"name": "นาย นราธิป ขุนอาจ",
"type": "ถอน-ฝาก",
"channel": "MOBILE",
"source": "bank",
"file": "KTB นราธิป ถอน-ฝาก ว/ด/ป.pdf",
"note": "ไม่แสดงเวลาในรายการฝาก-ถอน"
},
{
"subco": "3XB",
"provider": "AUTOPEER",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AUTOPEER",
"source": "pm",
"file": "3XB ATP ว/ด/ป ถอน.csv",
"note": ""
},
{
"subco": "3XB",
"provider": "AUTOPEER",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AUTOPEER",
"source": "pm",
"file": "3XB ATP ว/ด/ป ฝาก.csv",
"note": ""
},
{
"subco": "3XB",
"provider": "AZPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AZPAY",
"source": "pm",
"file": "3XB AZPAY ว/ด/ป ถอน.csv",
"note": ""
},
{
"subco": "3XB",
"provider": "AZPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AZPAY",
"source": "pm",
"file": "3XB AZPAY ว/ด/ป ฝาก.csv",
"note": ""
},
{
"subco": "3XB",
"provider": "12PAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "12pay",
"source": "pm",
"file": "3XB 12PAY ถอน ว/ด/ป.csv",
"note": ""
},
{
"subco": "3XB",
"provider": "12PAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "12pay",
"source": "pm",
"file": "3XB 12PAY ฝาก ว/ด/ป.csv",
"note": ""
},
{
"subco": "3XB",
"provider": "MYPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "Mypay",
"source": "pm",
"file": "3XB MYPAY ถอน ว/ด/ป.csv",
"note": ""
},
{
"subco": "3XB",
"provider": "LOCALPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "LOCALPAY",
"source": "pm",
"file": "3XB LOCALPAY ถอน ว/ด/ป.xlsx",
"note": "เปิดใช้สำหรับ 3XB"
},
{
"subco": "3XB",
"provider": "LOCALPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "LOCALPAY",
"source": "pm",
"file": "3XB LOCALPAY ฝาก ว/ด/ป.xlsx",
"note": "เปิดใช้สำหรับ 3XB"
},
{
"subco": "3XB",
"provider": "MYPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "Mypay",
"source": "pm",
"file": "3XB MYPAY ฝาก ว/ด/ป.csv",
"note": ""
},
{
"subco": "3XB",
"provider": "",
"bank": "BBL",
"account": "6517247760",
"accountRaw": "651-7-24776-0",
"name": "นาย จิรายุ แสงย้อย",
"type": "ถอน-ฝาก",
"channel": "mPhone",
"source": "bank",
"file": "BBL จิรายุ ถอน-ฝาก ว/ด/ป.pdf",
"note": "ไม่แสดงเวลาในรายการฝาก-ถอน"
},
{
"subco": "3XB",
"provider": "",
"bank": "KTB",
"account": "6640748576",
"accountRaw": "664-0748-576",
"name": "นวพล เหลืองอ่อน",
"type": "ถอน-ฝาก",
"channel": "MOBILE",
"source": "bank",
"file": "KTB นวพล ถอน-ฝาก ว/ด/ป.pdf",
"note": "ไม่แสดงเวลาในรายการฝาก-ถอน"
},
{
"subco": "FR8",
"provider": "",
"bank": "KBANK",
"account": "2273888465",
"accountRaw": "227-3-88846-5",
"name": "น.ส. สุวรรณี สร้อยแก้ว",
"type": "ถอน-ฝาก",
"channel": "K PLUS",
"source": "bank",
"file": "KB สุวรรณี ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "FR8",
"provider": "",
"bank": "KBANK",
"account": "1981674096",
"accountRaw": "198-1-67409-6",
"name": "น.ส. จิรภัทร์ เกื้อกูล",
"type": "ถอน-ฝาก",
"channel": "K PLUS",
"source": "bank",
"file": "KB จิรภัทร์ ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "FR8",
"provider": "",
"bank": "SCB",
"account": "4142322778",
"accountRaw": "414-232277-8",
"name": "นางสาว สิริพร แซ่โป่ว",
"type": "ถอน-ฝาก",
"channel": "ENET",
"source": "bank",
"file": "SCB สิริพร ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "FR8",
"provider": "",
"bank": "KTB",
"account": "3473031801",
"accountRaw": "347-303180-1",
"name": "นางสาว รวิวรรณ์ คำมี",
"type": "ถอน-ฝาก",
"channel": "MOBILE",
"source": "bank",
"file": "KTB รวิวรรณ ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "FR8",
"provider": "",
"bank": "BBL",
"account": "6517250129",
"accountRaw": "651-7-25012-9",
"name": "น.ส.เพ็ญศรี เกิดนิมิตร",
"type": "ถอน-ฝาก",
"channel": "mPhone",
"source": "bank",
"file": "BBL เพ็ญศรี ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "FR8",
"provider": "",
"bank": "SCB",
"account": "4311918665",
"accountRaw": "431-191866-5",
"name": "จิตติพัฒน์",
"type": "ถอน-ฝาก",
"channel": "ENET",
"source": "bank",
"file": "SCB จิตติพัฒน์ ถอน-ฝาก ว/ด/ป.pdf",
"note": "รวมรายการฝาก-ถอนในชีตเดียว"
},
{
"subco": "FR8",
"provider": "",
"bank": "SCB",
"account": "5034633029",
"accountRaw": "503-463302-9",
"name": "นาย ภานุพงษ์ พร้อมจิตย์",
"type": "ถอน-ฝาก",
"channel": "ENET",
"source": "bank",
"file": "SCB ภานุพงษ์ ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "FR8",
"provider": "",
"bank": "SCB",
"account": "4102050696",
"accountRaw": "410-205069-6",
"name": "นาย อำนาจ สาธุชาติ",
"type": "ถอน-ฝาก",
"channel": "ENET",
"source": "bank",
"file": "SCB อำนาจ ถอน-ฝาก ว/ด/ป.pdf",
"note": "บัญชียืนยันโดยผู้ดูแล 4 พ.ย. 2026"
},
{
"subco": "FR8",
"provider": "AUTOPEER",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AUTOPEER",
"source": "pm",
"file": "FR8 AUTOPEER ถอน ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "FR8",
"provider": "AUTOPEER",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AUTOPEER",
"source": "pm",
"file": "FR8 AUTOPEER ฝาก ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "FR8",
"provider": "AZPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AZPAY",
"source": "pm",
"file": "FR8 AZPAY ฝาก ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "FR8",
"provider": "CYBERPLUS",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "CYBERPLUS",
"source": "pm",
"file": "FR8 CYBERPLUS ถอน ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "FR8",
"provider": "CYBERPLUS",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "CYBERPLUS",
"source": "pm",
"file": "FR8 CYBERPLUS ฝาก ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "FR8",
"provider": "MYPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "Mypay",
"source": "pm",
"file": "FR8 Mypay ถอน ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "FR8",
"provider": "MYPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "Mypay",
"source": "pm",
"file": "FR8 Mypay ฝาก ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "AT4",
"provider": "",
"bank": "BBL",
"account": "6517248040",
"accountRaw": "651-7-24804-0",
"name": "นาย นรวร ผาสุข",
"type": "ถอน-ฝาก",
"channel": "mPhone",
"source": "bank",
"file": "BBL นรวร ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "AT4",
"provider": "",
"bank": "KTB",
"account": "2090879114",
"accountRaw": "209-0879-114",
"name": "นางสาว เบญจพร สุดตา",
"type": "ถอน-ฝาก",
"channel": "MOBILE",
"source": "bank",
"file": "KTB เบญจพร ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "AT4",
"provider": "",
"bank": "KTB",
"account": "6060748139",
"accountRaw": "606-0748-139",
"name": "นางสาว รัตนาพร มาคะบุตร",
"type": "ถอน-ฝาก",
"channel": "MOBILE",
"source": "bank",
"file": "KTB รัตนาพร ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "AT4",
"provider": "AUTOPEER",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AUTOPEER",
"source": "pm",
"file": "AT4 AUTOPEER ถอน ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "AT4",
"provider": "AUTOPEER",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AUTOPEER",
"source": "pm",
"file": "AT4 AUTOPEER ฝาก ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "AT4",
"provider": "AZPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AZPAY",
"source": "pm",
"file": "AT4 AZPAY ฝาก ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "AT4",
"provider": "CYBERPLUS",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "CYBERPLUS",
"source": "pm",
"file": "AT4 CYBERPLUS ถอน ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "AT4",
"provider": "CYBERPLUS",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "CYBERPLUS",
"source": "pm",
"file": "AT4 CYBERPLUS ฝาก ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "AT4",
"provider": "MYPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "Mypay",
"source": "pm",
"file": "AT4 Mypay ถอน ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "AT4",
"provider": "MYPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "Mypay",
"source": "pm",
"file": "AT4 Mypay ฝาก ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "SK8",
"provider": "",
"bank": "BBL",
"account": "6517249394",
"accountRaw": "651-7-24939-4",
"name": "น.ส. ดลยา หอมจันทร์",
"type": "ถอน-ฝาก",
"channel": "mPhone",
"source": "bank",
"file": "BBL ดลยา ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "SK8",
"provider": "",
"bank": "LBK",
"account": "1968765058",
"accountRaw": "196-8765-058",
"name": "นางสาว ปาหนัน สุขใจ",
"type": "ถอน-ฝาก",
"channel": "LBK",
"source": "bank",
"file": "KB ปาหนัน ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "SK8",
"provider": "AUTOPEER",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AUTOPEER",
"source": "pm",
"file": "SK8 AUTOPEER ถอน ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "SK8",
"provider": "AUTOPEER",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AUTOPEER",
"source": "pm",
"file": "SK8 AUTOPEER ฝาก ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "SK8",
"provider": "AZPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AZPAY",
"source": "pm",
"file": "SK8 AZPAY ฝาก ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "SK8",
"provider": "CYBERPLUS",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "CYBERPLUS",
"source": "pm",
"file": "SK8 CYBERPLUS ถอน ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "SK8",
"provider": "CYBERPLUS",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "CYBERPLUS",
"source": "pm",
"file": "SK8 CYBERPLUS ฝาก ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "SK8",
"provider": "MYPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "Mypay",
"source": "pm",
"file": "SK Mypay ถอน ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "SK8",
"provider": "MYPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "Mypay",
"source": "pm",
"file": "SK Mypay ฝาก ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "MR9",
"provider": "",
"bank": "SCB",
"account": "5034674009",
"accountRaw": "503-467400-9",
"name": "คุณากร",
"type": "ถอน-ฝาก",
"channel": "ENET",
"source": "bank",
"file": "SCB คุณากร ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "MR9",
"provider": "",
"bank": "KBANK",
"account": "1998218930",
"accountRaw": "199-8-21893-0",
"name": "น.ส. สิริพร แซ่โป่ว",
"type": "ถอน-ฝาก",
"channel": "K PLUS",
"source": "bank",
"file": "KB สิริพร ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "MR9",
"provider": "",
"bank": "KTB",
"account": "6648590203",
"accountRaw": "664-8590-203",
"name": "นาย มโนชา ชมภู",
"type": "ถอน-ฝาก",
"channel": "MOBILE",
"source": "bank",
"file": "KTB มโนชา ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "MR9",
"provider": "AUTOPEER",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AUTOPEER",
"source": "pm",
"file": "MR9 ATP ถอน ว/ด/ป.csv",
"note": ""
},
{
"subco": "MR9",
"provider": "AUTOPEER",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AUTOPEER",
"source": "pm",
"file": "MR9 ATP ฝาก ว/ด/ป.csv",
"note": ""
},
{
"subco": "MR9",
"provider": "AZPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AZPAY",
"source": "pm",
"file": "MR9 AZPAY ถอน ว/ด/ป.csv",
"note": ""
},
{
"subco": "MR9",
"provider": "AZPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AZPAY",
"source": "pm",
"file": "MR9 AZPAY ฝาก ว/ด/ป.csv",
"note": ""
},
{
"subco": "MR9",
"provider": "MYPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "Mypay",
"source": "pm",
"file": "MR9 MYPAY ถอน ว/ด/ป.csv",
"note": ""
},
{
"subco": "MR9",
"provider": "MYPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "Mypay",
"source": "pm",
"file": "MR9 MYPAY ฝาก ว/ด/ป.csv",
"note": ""
},
{
"subco": "MR9",
"provider": "12PAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "12pay",
"source": "pm",
"file": "MR9 12PAY ถอน ว/ด/ป.csv",
"note": ""
},
{
"subco": "MR9",
"provider": "12PAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "12pay",
"source": "pm",
"file": "MR9 12PAY ฝาก ว/ด/ป.csv",
"note": ""
},
{
"subco": "MC8",
"provider": "",
"bank": "SCB",
"account": "4312127429",
"accountRaw": "431-212742-9",
"name": "นางสาว จันทร์ทิวา อินพุ่ม",
"type": "ถอน-ฝาก",
"channel": "ENET",
"source": "bank",
"file": "SCB จันทร์ทิวา ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "MC8",
"provider": "",
"bank": "KBANK",
"account": "1998545397",
"accountRaw": "199-8-54539-7",
"name": "นาย ทินกร โฉมสะอาด",
"type": "ถอน-ฝาก",
"channel": "K PLUS",
"source": "bank",
"file": "KB ทินกร ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "MC8",
"provider": "",
"bank": "BAY",
"account": "1701694610",
"accountRaw": "170-1694-610",
"name": "นาย อภิเชษฐ์ จันทร์สำราญ",
"type": "ถอน-ฝาก",
"channel": "MOBILE",
"source": "bank",
"file": "BAY อภิเชษฐ์ ถอน-ฝาก.pdf",
"note": ""
},
{
"subco": "MC8",
"provider": "AZPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AZPAY",
"source": "pm",
"file": "MC8 AZPAY ถอน ว/ด/ป.csv",
"note": ""
},
{
"subco": "MC8",
"provider": "AZPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AZPAY",
"source": "pm",
"file": "MC8 AZPAY ฝาก ว/ด/ป.csv",
"note": ""
},
{
"subco": "MC8",
"provider": "MYPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "Mypay",
"source": "pm",
"file": "MC8 MYPAY ถอน ว/ด/ป.csv",
"note": ""
},
{
"subco": "MC8",
"provider": "MYPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "Mypay",
"source": "pm",
"file": "MC8 MYPAY ฝาก ว/ด/ป.csv",
"note": ""
},
{
"subco": "MC8",
"provider": "AUTOPEER",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AUTOPEER",
"source": "pm",
"file": "MC8 ATP ถอน ว/ด/ป.csv",
"note": ""
},
{
"subco": "MC8",
"provider": "AUTOPEER",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AUTOPEER",
"source": "pm",
"file": "MC8 ATP ฝาก ว/ด/ป.csv",
"note": ""
},
{
"subco": "UR9",
"provider": "",
"bank": "SCB",
"account": "4201154177",
"accountRaw": "420-115417-7",
"name": "คมสัน",
"type": "ถอน-ฝาก",
"channel": "ENET",
"source": "bank",
"file": "SCB คมสัน ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "UR9",
"provider": "",
"bank": "KBANK",
"account": "1998227220",
"accountRaw": "199-8-22722-0",
"name": "นาย ชัยยา จันทรโชติ",
"type": "ถอน-ฝาก",
"channel": "K PLUS",
"source": "bank",
"file": "KB ชัยยา ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "UR9",
"provider": "",
"bank": "KTB",
"account": "6657497121",
"accountRaw": "665-7497-121",
"name": "นาย ณัฐพล งามถนอม",
"type": "ถอน-ฝาก",
"channel": "MOBILE",
"source": "bank",
"file": "KTB ณัฐพล ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "UR9",
"provider": "",
"bank": "KTB",
"account": "6643745675",
"accountRaw": "664-3745-675",
"name": "นาย คมสัน ศรีพันธ์",
"type": "ถอน-ฝาก",
"channel": "MOBILE",
"source": "bank",
"file": "KTB คมสัน ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "UR9",
"provider": "AUTOPEER",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AUTOPEER",
"source": "pm",
"file": "Ur9 ATP ถอน ว/ด/ป.csv",
"note": ""
},
{
"subco": "UR9",
"provider": "AUTOPEER",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AUTOPEER",
"source": "pm",
"file": "Ur9 ATP ฝาก ว/ด/ป.csv",
"note": ""
},
{
"subco": "UR9",
"provider": "AZPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AZPAY",
"source": "pm",
"file": "Ur9 AZPAY ถอน ว/ด/ป.csv",
"note": ""
},
{
"subco": "UR9",
"provider": "AZPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AZPAY",
"source": "pm",
"file": "Ur9 AZPAY ฝาก ว/ด/ป.csv",
"note": ""
},
{
"subco": "UR9",
"provider": "MYPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "Mypay",
"source": "pm",
"file": "Ur9 MYPAY ถอน ว/ด/ป.csv",
"note": ""
},
{
"subco": "UR9",
"provider": "MYPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "Mypay",
"source": "pm",
"file": "Ur9 MYPAY ถอน ว/ด/ป.csv",
"note": "ชื่อไฟล์ซ้ำ(น่าจะฝาก)"
},
{
"subco": "PS8",
"provider": "",
"bank": "SCB",
"account": "5292894087",
"accountRaw": "529-289408-7",
"name": "นาย นรวร ผาสุข",
"type": "ถอน-ฝาก",
"channel": "ENET",
"source": "bank",
"file": "SCB นรวร ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "PS8",
"provider": "",
"bank": "KTB",
"account": "6640746468",
"accountRaw": "664-0746-468",
"name": "นาย ธนวิชญ์ จานทอง",
"type": "ถอน-ฝาก",
"channel": "MOBILE",
"source": "bank",
"file": "KTB ธนวิชญ์ ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "PS8",
"provider": "AUTOPEER",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AUTOPEER",
"source": "pm",
"file": "Ps8 ATP ถอน ว/ด/ป.csv",
"note": ""
},
{
"subco": "PS8",
"provider": "AUTOPEER",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AUTOPEER",
"source": "pm",
"file": "Ps8 ATP ฝาก ว/ด/ป.csv",
"note": ""
},
{
"subco": "PS8",
"provider": "AZPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AZPAY",
"source": "pm",
"file": "PS8 AZPAY ถอน ว/ด/ป.csv",
"note": ""
},
{
"subco": "PS8",
"provider": "AZPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AZPAY",
"source": "pm",
"file": "PS8 AZPAY ฝาก ว/ด/ป.csv",
"note": ""
},
{
"subco": "PS8",
"provider": "MYPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "Mypay",
"source": "pm",
"file": "PS8 MYPAY ถอน ว/ด/ป.csv",
"note": ""
},
{
"subco": "PS8",
"provider": "MYPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "Mypay",
"source": "pm",
"file": "PS8 MYPAY ฝาก ว/ด/ป.csv",
"note": ""
},
{
"subco": "7M",
"provider": "",
"bank": "KBANK",
"account": "1953167154",
"accountRaw": "195-3-16715-4",
"name": "น.ส. เพ็ญศรี เกิดนิมิตร",
"type": "ถอน",
"channel": "K PLUS",
"source": "bank",
"file": "KB เพ็ญศรี ถอน ว/ด/ป.pdf",
"note": "ถอนอย่างเดียว"
},
{
"subco": "7M",
"provider": "",
"bank": "TMN",
"account": "0812792075",
"accountRaw": "081-2792-075",
"name": "คุณรุ่งฟ้า แซ่ตั้ง",
"type": "ถอน-ฝาก",
"channel": "MOBILE",
"source": "bank",
"file": "TMN รุ่งฟ้า ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "7M",
"provider": "",
"bank": "TMN",
"account": "0639274201",
"accountRaw": "063-9274-201",
"name": "คุณสรวิศา อาญาเมือง",
"type": "ถอน-ฝาก",
"channel": "MOBILE",
"source": "bank",
"file": "TMN สรวิศา ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "7M",
"provider": "AUTOPEER",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AUTOPEER",
"source": "pm",
"file": "รายการถอน ATP PM ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "7M",
"provider": "COREPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "COREPAY",
"source": "pm",
"file": "รายการถอน COREPAY PM ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "7M",
"provider": "COREPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "COREPAY",
"source": "pm",
"file": "รายการฝาก COREPAY PM ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "7M",
"provider": "AUTOPEER",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AUTOPEER",
"source": "pm",
"file": "รายการฝาก ATP PM ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "7M",
"provider": "AZPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AZPAY",
"source": "pm",
"file": "รายการถอน AZ PM ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "7M",
"provider": "AZPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "AZPAY",
"source": "pm",
"file": "รายการฝาก AZ PM ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "7M",
"provider": "CYBERPLUS",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "CYBERPLUS",
"source": "pm",
"file": "รายการถอน CBY PM ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "7M",
"provider": "CYBERPLUS",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "CYBERPLUS",
"source": "pm",
"file": "รายการฝากCBY PM ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "7M",
"provider": "MYPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "Mypay",
"source": "pm",
"file": "รายการถอน MPAY PM ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "7M",
"provider": "LOCALPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "LOCALPAY",
"source": "pm",
"file": "รายการถอน LOCALPAY PM ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "7M",
"provider": "LOCALPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "LOCALPAY",
"source": "pm",
"file": "รายการฝาก LOCALPAY PM ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "7M",
"provider": "MYPAY",
"bank": "",
"account": "",
"accountRaw": "",
"name": "",
"type": "PM",
"channel": "Mypay",
"source": "pm",
"file": "รายการฝาก MPAY PM ว/ด/ป.xlsx",
"note": ""
},
{
"subco": "7M",
"provider": "",
"bank": "SCB",
"account": "5034633891",
"accountRaw": "503-463389-1",
"name": "นาย สมภพ ไวไธสง",
"type": "ถอน-ฝาก",
"channel": "ENET",
"source": "bank",
"file": "SCB สมภพ ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "7M",
"provider": "",
"bank": "KBANK",
"account": "1953583301",
"accountRaw": "195-358330-1",
"name": "นาย กิตติ ปานแสงทอง",
"type": "ถอน-ฝาก",
"channel": "K PLUS",
"source": "bank",
"file": "KB กิตติ ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "7M",
"provider": "",
"bank": "SCB",
"account": "6242596342",
"accountRaw": "624-259634-2",
"name": "นางสาว แววดาว ประกอบทรัพย์",
"type": "ถอน-ฝาก",
"channel": "ENET",
"source": "bank",
"file": "SCB แววดาว ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
},
{
"subco": "7M",
"provider": "",
"bank": "SCB",
"account": "5034633346",
"accountRaw": "503-463334-6",
"name": "นาย สุคร ชัยภา",
"type": "ถอน-ฝาก",
"channel": "ENET",
"source": "bank",
"file": "SCB สุคร ถอน-ฝาก ว/ด/ป.pdf",
"note": ""
}
];

  // AMB provider aliases contain no bank/customer data.
  for (const provider of ['AUTOPEER','ASKMEPAY']) ACCOUNTS.push({subco:'3NF',provider,bank:'',account:'',name:provider,type:'ถอน-ฝาก',channel:provider,source:'pm',file:provider,note:'AMB'});
  const TITLE_RE = /^(คุณ|นางสาว|นาง|นาย|น\.ส\.|น\.ส|ที่)/;
  // mc8_catpay_v1: register both MC8 directions; parser enforces the start date.
  for (const direction of ["D", "W"]) ACCOUNTS.push({subco:"MC8",provider:"CATPAY",bank:"",account:"",accountRaw:"",name:"",type:"PM",channel:"CATPAY",source:"pm",file:`MC8_PM_CATPAY_${direction}_ว-ด-ป.csv`,note:"CATPAY (P2P) · MC8 · เริ่มวันที่ข้อมูล 2026-12-21"});
  // mr9_catpay_v1: CATPAY also uses the same reviewed rules for MR9.
  for (const direction of ["D", "W"]) ACCOUNTS.push({subco:"MR9",provider:"CATPAY",bank:"",account:"",accountRaw:"",name:"",type:"PM",channel:"CATPAY",source:"pm",file:`MR9_PM_CATPAY_${direction}_ว-ด-ป.csv`,note:"CATPAY (P2P) · MR9"});
  // สองบัญชีใหม่นี้เปิดเฉพาะ 3XB ตามกฎฝาก/ถอนที่ผู้ใช้ยืนยัน
  for (const [provider, label] of [['CATPAY','3xbet_catpay(catpay)(P2P)'],['JINLIPAY','พร้อมเพย์-JLP(jinlipay)(P2P)']]) {
    for (const direction of ['ถอน','ฝาก']) ACCOUNTS.push({subco:'3XB',provider,bank:'',account:'',accountRaw:'',name:'',type:'PM',channel:provider,source:'pm',file:`3XB_PM_${provider}_${direction === 'ฝาก' ? 'D' : 'W'}_ว-ด-ป.xlsx`,note:label+' · 3XB'});
  }
  // CELOX is enabled for 3XB only until source and BO samples are verified
  // for another XB company.
  for (const direction of ['ถอน', 'ฝาก']) ACCOUNTS.push({subco:'3XB',provider:'CELOX',bank:'',account:'',accountRaw:'',name:'',type:'PM',channel:'CELOX',source:'pm',file:`3X_PM_CELOX_${direction === 'ฝาก' ? 'D' : 'W'}_ว-ด-ป.csv`,note:'พร้อมเพย์-CLX(celox)(P2P) · 3XB'});
  // MONOPAY sample verified for MR9 only. Keep the exact BO label for display.
  for (const direction of ['ถอน', 'ฝาก']) ACCOUNTS.push({subco:'MR9',provider:'MONOPAY',bank:'',account:'',accountRaw:'',name:'',type:'PM',channel:'MONOPAY',source:'pm',file:`MR9_PM_MONOPAY_${direction === 'ฝาก' ? 'D' : 'W'}_ว-ด-ป.csv`,note:'พร้อมเพย์-MNP(monopay)(P2P) · MR9'});
  // XB keeps the channel available even when it is temporarily unused.
  for (const subco of ['3XB','MC8','MR9','PS8','UR9']) {
    for (const direction of ['ถอน','ฝาก']) ACCOUNTS.push({subco,provider:'ANT',bank:'',account:'',accountRaw:'',name:'',type:'PM',channel:'ANT',source:'pm',file:`${subco} ANT ${direction} ว/ด/ป.xlsx`,note:'ANT-AU (anypay) · เครือ XB'});
  }
  const BANK_KW = { scb:"SCB", kb:"KBANK", kbank:"KBANK", ktb:"KTB", bbl:"BBL", gsb:"GSB", tmn:"TMN", bay:"BAY", lbk:"LBK", krungsri:"BAY", ttb:"TTB", uob:"UOB" };
  const PM_KW = { thpay:"ASKMEPAY", askmepay:"ASKMEPAY", catpay:"CATPAY", jinlipay:"JINLIPAY", jlp:"JINLIPAY", atp:"AUTOPEER", autopeer:"AUTOPEER", az:"AZPAY", azpay:"AZPAY",
                  cby:"CYBERPLUS", cyber:"CYBERPLUS", cyberplus:"CYBERPLUS", cynerplus:"CYBERPLUS", "12pay":"12PAY", "123pay":"12PAY", mypay:"MYPAY",
                  localpay:"LOCALPAY", locelpay:"LOCALPAY", qpay:"QPAY", celox:"CELOX", clx:"CELOX", monopay:"MONOPAY", mnp:"MONOPAY" };

  function normalizeAccount(s, bank) {
    let d = String(s || "").replace(/\D/g, "");
    if (bank === "TMN" && d.length === 9) d = "0" + d; // เบอร์ทรูมันนี่ตัด 0 หน้า
    return d;
  }
  // ตัดวรรณยุกต์/การันต์/ไม้ไต่คู้ (U+0E47–U+0E4E) ที่มักหายไปตอนตั้งชื่อไฟล์ เช่น "อภิเชษฐ์" vs "อภิเชษฐ"
  // คงสระไว้ (ต่ำกว่า 0E47) ชื่อจึงยังแยกจากกันได้
  const norm = (s) => String(s || "").toLowerCase().replace(/[็-๎]/g, "");
  function tokens(s){ return norm(s).replace(/[._/\\()-]/g," ").split(/\s+/).filter(Boolean); }
  function nameWords(name){
    return String(name||"").split(/\s+/).map((w)=>w.replace(TITLE_RE,"")).filter((w)=>w.length>=2);
  }
  function dirOf(fileName){
    const r = norm(fileName);
    const toks = tokens(fileName);
    const deposit = /ฝาก|deposit/.test(r) || toks.includes("d") || toks.includes("dw");
    const withdraw = /ถอน|withdraw/.test(r) || toks.includes("w") || toks.includes("dw");
    if (deposit && withdraw) return "both";
    if (deposit) return "deposit";
    if (withdraw) return "withdraw";
    return null;
  }
  // ตรวจ ธนาคาร/ผู้ให้บริการ จากชื่อไฟล์ (รองรับคำที่เขียนติดกัน)
  function detectFromName(fileName){
    const raw = norm(fileName), toks = tokens(fileName);
    let bank=null, pm=null;
    if (toks.includes('ant') || toks.includes('anypay')) pm='ANT';
    for (const t of toks){ if (BANK_KW[t]){ bank=BANK_KW[t]; break; } }
    if (!pm) for (const t of toks){ if (PM_KW[t]){ pm=PM_KW[t]; break; } }
    if (!pm){ for (const k in PM_KW){ if (k.length>=3 && raw.includes(k)){ pm=PM_KW[k]; break; } } }
    if (!bank){ for (const k in BANK_KW){ if (k.length>=3 && raw.includes(k)){ bank=BANK_KW[k]; break; } } }
    return { bank, pm, toks, raw };
  }

  /* คืนบัญชี/ช่องทางในทะเบียนที่ตรงกับชื่อไฟล์มากที่สุด */
  function matchFile(fileName){
    const { bank, pm, raw } = detectFromName(fileName);
    const direction = dirOf(fileName);
    // Read a new AMB account from its PDF, never from another company's holder.
    if(bank && /(?:^|[_\s-])3NF(?=[_\s.-]|$)/i.test(String(fileName)))
      return {match:{subco:'3NF',bank,account:'',source:'bank'},direction,score:2};
    if (pm){
      // ไฟล์ PM: ผู้ให้บริการ + บริษัทย่อยในชื่อไฟล์ (ยุบ ถอน/ฝาก เป็นบัญชีเดียว)
      const fileToks = tokens(fileName);
      // 1) จับชื่อบริษัทย่อยแบบเต็ม เช่น "sk8" (รวมกรณีเขียนติดกับคำอื่น)
      let hit = ACCOUNTS.filter((a)=>a.source==="pm" && a.provider===pm && norm(a.subco).length>=2 && raw.includes(norm(a.subco)));
      if (!hit.length && pm === 'CELOX' && fileToks.includes('3x')) hit = ACCOUNTS.filter((a)=>a.source==='pm' && a.provider==='CELOX' && a.subco==='3XB');
      if (!hit.length && ['CATPAY','JINLIPAY'].includes(pm) && (fileToks.includes('3x') || fileToks.includes('3xbet'))) hit = ACCOUNTS.filter((a)=>a.source==='pm' && a.provider===pm && a.subco==='3XB');
      // 2) ถ้าไม่เจอ ลองตัวย่อ = ตัดเลขท้าย (sk8->sk, mr9->mr) แต่ต้องเป็น "คำเดี่ยว" ในชื่อไฟล์ และชี้ชัดบริษัทเดียว
      if (!hit.length){
        const shortHit = ACCOUNTS.filter((a)=>{
          if (a.source!=="pm" || a.provider!==pm) return false;
          const sh = norm(a.subco).replace(/\d+$/, "");
          return sh.length>=2 && fileToks.includes(sh);
        });
        if (new Set(shortHit.map((a)=>a.subco)).size === 1) hit = shortHit;
      }
      if (hit.length){
        const a=hit[0];
        return { match:{subco:a.subco,provider:a.provider,channel:a.channel,source:"pm",account:""}, direction, score:2 };
      }
      // เจอผู้ให้บริการแต่ไม่มีบริษัทย่อยในชื่อไฟล์ -> กำกวม
      const subs=[...new Set(ACCOUNTS.filter((a)=>a.source==="pm"&&a.provider===pm).map((a)=>a.subco))];
      return { match:null, provider:pm, direction, ambiguousSubco:subs, reason:"ไฟล์ PM ไม่มีชื่อบริษัทย่อยในชื่อไฟล์ (เพิ่มบริษัทย่อยในชื่อไฟล์)" };
    }
    if (bank){
      const scored = ACCOUNTS.filter((a)=>a.source==="bank" && a.bank===bank)
        .map((a)=>({a, score: nameWords(a.name).filter((w)=>raw.includes(norm(w))).length}))
        .filter((x)=>x.score>0)
        .sort((x,y)=>y.score-x.score);
      if (!scored.length) return { match:null, bank, direction, reason:"พบธนาคารแต่จับชื่อบัญชีไม่ได้" };
      const top=scored.filter((c)=>c.score===scored[0].score);
      const a=top[0].a;
      const res={ match:{subco:a.subco,provider:a.provider,bank:a.bank,account:a.account,name:a.name,source:"bank"}, direction, score:top[0].score };
      if (top.length>1) res.ambiguous=top.map((c)=>c.a.account);
      return res;
    }
    return { match:null, direction, reason:"ระบุธนาคาร/ผู้ให้บริการจากชื่อไฟล์ไม่ได้" };
  }

  function byAccount(accountDigits){
    const d=normalizeAccount(accountDigits);
    return ACCOUNTS.find((a)=>a.account && (a.account===d || normalizeAccount(a.account)===d)) || null;
  }
  return { ACCOUNTS, normalizeAccount, matchFile, byAccount, detectFromName, dirOf };
})();
if (typeof window !== "undefined") window.Registry = Registry;
if (typeof module !== "undefined") module.exports = Registry;
