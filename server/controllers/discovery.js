import * as discovery from '../models/discovery.js';

export async function findCategories(req, res) {
  res.json(await discovery.findCategories(req.query));
}

export async function findProducts(req, res) {
  res.json(await discovery.findProducts(req.query));
}

export async function findProductBrands(req, res) {
  res.json(await discovery.findProductBrands(req.query));
}

export async function compareProducts(req, res) {
  res.json(await discovery.compareProducts(req.query));
}

export async function findProduct(req, res) {
  res.json(await discovery.findProduct(req.params.id, req.query));
}

export async function findCompanies(req, res) {
  res.json(await discovery.findCompanies(req.query));
}

export async function findNearbyCompanies(req, res) {
  res.json(await discovery.findNearbyCompanies(req.body));
}

export async function findCompany(req, res) {
  res.json(await discovery.findCompany(req.params.id, req.query));
}
