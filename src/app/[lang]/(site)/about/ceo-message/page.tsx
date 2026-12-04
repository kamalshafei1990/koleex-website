import type {Metadata} from "next";
import {DynamicPage,pageMetadata} from "@/components/cms/DynamicPage";
type Props={params:Promise<{lang:string}>};
export async function generateMetadata({params}:Props):Promise<Metadata>{return pageMetadata("about-ceo-message",{},(await params).lang);}
export default async function Page({params}:Props){return <DynamicPage slug="about-ceo-message" lang={(await params).lang}/>;}
